// S3-compatible object storage (AWS, MinIO, Ceph, R2…): AWS Signature V4, buckets as top-level folders (or one fixed
// bucket), "folders" as key prefixes, large files in multipart uploads.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import type { Readable } from 'node:stream'
import { DIR, notFound, PART, partsOf, splitRoot, type Backend, type Entry, type Part, type Stat } from './backend'
import {
  blocks,
  encPath,
  expect,
  hashFile,
  header,
  hmac,
  lengthOf,
  qs,
  rangeFrom,
  readText,
  request,
  sha,
  statusError,
  text,
  val,
  type Headers,
} from './http'
import { agentFor, type Proxy } from './proxy'

export interface Credentials {
  accessKey: string
  secret: string
  token?: string
  /** ms, for temporary credentials */
  expires?: number
}

/** fixed keys, or temporary ones renewed on demand */
export type CredentialSource = Credentials | { get(): Promise<Credentials> }

const AUTH_CODES = ['InvalidAccessKeyId', 'SignatureDoesNotMatch', 'InvalidToken', 'ExpiredToken']

export function s3Error(status: number, body: string) {
  const code = val(body, 'Code')
  const message = val(body, 'Message')
  const auth = status === 401 || AUTH_CODES.includes(code ?? '')
  return statusError(status, auth, auth ? (code ?? '') : `${code || 'HTTP ' + status}${message ? ': ' + message : ''}`)
}

const amzDate = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, '')

function signingKey(secret: string, day: string, region: string, service: string): Buffer {
  return hmac(hmac(hmac(hmac('AWS4' + secret, day), region), service), 'aws4_request')
}

export interface SignInput {
  method: string
  url: string
  query?: Record<string, string>
  headers?: Headers
  /** the sha256 of the body */
  payload: string
  region: string
  accessKey: string
  secret: string
  token?: string
  service?: string
  date?: Date
}

/** AWS Signature V4: the full header set, Authorization included */
export function sign(input: SignInput): Headers {
  const { method, url, query = {}, headers = {}, payload, region, accessKey, secret, token, service = 's3' } = input
  const u = new URL(url)
  const amz = amzDate(input.date ?? new Date())
  const day = amz.slice(0, 8)
  const h: Headers = {
    ...headers,
    ...{ host: u.host, 'x-amz-date': amz },
    ...(service === 's3' ? { 'x-amz-content-sha256': payload } : {}),
    ...(token ? { 'x-amz-security-token': token } : {}),
  }
  const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, ' ')]))
  const names = Object.keys(lower).sort()
  const canonical = [
    method,
    u.pathname,
    qs(query),
    names.map(n => `${n}:${lower[n]}\n`).join(''),
    names.join(';'),
    payload,
  ]
  const scope = `${day}/${region}/${service}/aws4_request`
  const signature = crypto
    .createHmac('sha256', signingKey(secret, day, region, service))
    .update(['AWS4-HMAC-SHA256', amz, scope, sha(canonical.join('\n'))].join('\n'))
    .digest('hex')
  const credential = `Credential=${accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`
  return { ...h, authorization: `AWS4-HMAC-SHA256 ${credential}` }
}

export interface PresignInput {
  url: string
  region: string
  accessKey: string
  secret: string
  token?: string
  expires?: number
  date?: Date
}

/** AWS Signature V4 query-string signing (presigned GET): the full URL */
export function presign({ url, region, accessKey, secret, token, expires = 3600, date = new Date() }: PresignInput) {
  const u = new URL(url)
  const amz = amzDate(date)
  const day = amz.slice(0, 8)
  const scope = `${day}/${region}/s3/aws4_request`
  const query = {
    ...{ 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${accessKey}/${scope}`, 'X-Amz-Date': amz },
    ...{ 'X-Amz-Expires': String(expires), 'X-Amz-SignedHeaders': 'host' },
    ...(token ? { 'X-Amz-Security-Token': token } : {}),
  }
  const canonical = ['GET', u.pathname, qs(query), `host:${u.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const signature = crypto
    .createHmac('sha256', signingKey(secret, day, region, 's3'))
    .update(['AWS4-HMAC-SHA256', amz, scope, sha(canonical)].join('\n'))
    .digest('hex')
  return `${u.origin}${u.pathname}?${qs(query)}&X-Amz-Signature=${signature}`
}

export interface S3Config {
  url: string
  region: string
  /** one bucket only; otherwise the buckets are the top-level folders */
  bucket?: string
  /** https://bucket.host/key rather than https://host/bucket/key */
  virtualHost?: boolean
  partSize?: number
  proxy?: Proxy
}

interface Call {
  query?: Record<string, string>
  headers?: Headers
  body?: string | Buffer
  file?: string
  range?: Part
}

/** path-style: bucket/key; virtual-hosted: the key alone (the bucket is in the host name) */
function pathOf(bucket: string, key: string, virtual: boolean): string {
  const keyPath = key ? encPath(key) : ''
  if (virtual) return keyPath
  if (!bucket) return ''
  return keyPath ? `${bucket}/${keyPath}` : bucket
}

const ok = (res: IncomingMessage, codes = [200, 204]) => expect(res, codes, s3Error)
const xmlOf = async (res: IncomingMessage, codes?: number[]) => readText(await ok(res, codes))
const mtimeOf = (date: string | undefined) => Date.parse(date ?? '') || 0
const listQuery = (prefix: string, token?: string, delimiter?: string): Record<string, string> => ({
  ...{ 'list-type': '2', prefix },
  ...(delimiter ? { delimiter } : {}),
  ...(token ? { 'continuation-token': token } : {}),
})
const nextToken = (xml: string) => (val(xml, 'IsTruncated') === 'true' ? val(xml, 'NextContinuationToken') : undefined)

class S3 implements Backend {
  private readonly cfg: S3Config
  private base: URL
  private readonly basePath: string
  private readonly partSize: number

  constructor(
    config: S3Config,
    private readonly creds: CredentialSource,
  ) {
    this.cfg = { ...config }
    this.base = new URL(config.url)
    this.basePath = this.base.pathname.replace(/\/+$/, '')
    this.partSize = config.partSize || PART
  }

  private split(p: string): { bucket: string; key: string } {
    const { root, key } = splitRoot(p, this.cfg.bucket ?? '')
    return { bucket: root, key }
  }

  private credentials(): Promise<Credentials> {
    return 'get' in this.creds ? this.creds.get() : Promise.resolve(this.creds)
  }

  /** virtual-hosted: https://bucket.host/key (the bucket listing keeps the bare endpoint); path-style: host/bucket/key */
  private urlFor(bucket: string, key: string, query: Record<string, string> = {}): string {
    const { protocol, host, origin } = this.base
    const virtual = !!this.cfg.virtualHost && !!bucket
    const root = virtual ? `${protocol}//${bucket}.${host}${this.basePath}` : `${origin}${this.basePath}`
    return `${root}/${pathOf(bucket, key, virtual)}${Object.keys(query).length ? '?' + qs(query) : ''}`
  }

  private async call(method: string, bucket: string, key: string, options: Call = {}): Promise<IncomingMessage> {
    const res = await this.send(method, bucket, key, options)
    if (!this.movedRegion(res)) return res
    res.resume()
    return this.send(method, bucket, key, options)
  }

  private async send(method: string, bucket: string, key: string, call: Call): Promise<IncomingMessage> {
    const { query = {}, headers = {}, body, file, range } = call
    const url = this.urlFor(bucket, key, query)
    const payload = file ? await hashFile(file, range ?? {}) : sha(body || '')
    const h = sign({ method, url, query, headers, payload, region: this.cfg.region, ...(await this.credentials()) })
    if (file || method === 'PUT' || method === 'POST') h['content-length'] = String(await lengthOf(file, range, body))
    const agent = agentFor({ proxy: this.cfg.proxy }, this.base.protocol)
    return request(method, url, h, file ? fs.createReadStream(file, range ?? {}) : body, agent)
  }

  /** a bucket in another region: S3 names it in x-amz-bucket-region; it is followed once and remembered */
  private movedRegion(res: IncomingMessage): boolean {
    const region = header(res, 'x-amz-bucket-region')
    if (!region || region === this.cfg.region || ![301, 307, 400, 403].includes(res.statusCode ?? 0)) return false
    this.cfg.region = region
    if (/^s3\.[a-z0-9-]+\.amazonaws\.com$/.test(this.base.host))
      this.base = new URL(`https://s3.${region}.amazonaws.com`)
    return true
  }

  private async keys(bucket: string, prefix: string): Promise<string[]> {
    const out: string[] = []
    let token: string | undefined
    do {
      const xml = await xmlOf(await this.call('GET', bucket, '', { query: listQuery(prefix, token) }))
      out.push(...blocks(xml, 'Contents').map(c => text(c, 'Key')))
      token = nextToken(xml)
    } while (token)
    return out
  }

  private async copy(bucket: string, key: string, toBucket: string, toKey: string): Promise<void> {
    const headers = { 'x-amz-copy-source': `/${bucket}/${encPath(key)}` }
    const xml = await xmlOf(await this.call('PUT', toBucket, toKey, { headers }), [200])
    if (/<Error[\s>]/.test(xml)) throw s3Error(500, xml)
  }

  private async del(bucket: string, key: string): Promise<void> {
    await xmlOf(await this.call('DELETE', bucket, key), [200, 204, 404])
  }

  async ping(): Promise<void> {
    const { bucket } = this.split('/')
    const query: Record<string, string> = bucket ? { 'list-type': '2', 'max-keys': '1' } : {}
    await xmlOf(await this.call('GET', bucket, '', { query }), [200])
  }

  async stat(p: string): Promise<Stat> {
    const { bucket, key } = this.split(p)
    if (!bucket || (!key && this.cfg.bucket)) return DIR
    const res = await this.call('HEAD', bucket, key)
    res.resume()
    if (!key) return statusOf(res, p, DIR)
    if (res.statusCode === 200)
      return {
        dir: false,
        size: Number(res.headers['content-length']) || 0,
        mtime: mtimeOf(res.headers['last-modified']),
      }
    if (res.statusCode !== 404) throw s3Error(res.statusCode ?? 0, '')
    // a "folder": keys under the prefix
    const query = { 'list-type': '2', prefix: key + '/', 'max-keys': '1' }
    if (Number(val(await xmlOf(await this.call('GET', bucket, '', { query })), 'KeyCount')) > 0) return DIR
    throw notFound(p)
  }

  async list(p: string): Promise<Entry[]> {
    const { bucket, key } = this.split(p)
    if (!bucket) return this.buckets()
    const prefix = key ? key + '/' : ''
    const out: Entry[] = []
    let token: string | undefined
    do {
      const xml = await xmlOf(await this.call('GET', bucket, '', { query: listQuery(prefix, token, '/') }))
      out.push(...listedFiles(xml, prefix), ...listedFolders(xml, prefix))
      token = nextToken(xml)
    } while (token)
    return out
  }

  private async buckets(): Promise<Entry[]> {
    const xml = await xmlOf(await this.call('GET', '', ''))
    return blocks(xml, 'Bucket').map(b => ({
      name: text(b, 'Name'),
      dir: true,
      mtime: mtimeOf(val(b, 'CreationDate')),
    }))
  }

  async mkdir(p: string): Promise<void> {
    const { bucket, key } = this.split(p)
    if (!bucket) throw new Error('Select a bucket first')
    if (key) return void (await xmlOf(await this.call('PUT', bucket, key + '/')))
    const region = this.cfg.region
    const body =
      region === 'us-east-1'
        ? undefined
        : `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${region}</LocationConstraint></CreateBucketConfiguration>`
    await xmlOf(await this.call('PUT', bucket, '', { body }))
  }

  async remove(p: string, dir?: boolean): Promise<void> {
    const { bucket, key } = this.split(p)
    if (!bucket) throw new Error('Select a bucket first')
    if (!key) return void (await xmlOf(await this.call('DELETE', bucket, '')))
    await this.del(bucket, dir ? key + '/' : key)
  }

  /** a copy then a deletion, key by key for a folder */
  async move(a: string, b: string): Promise<void> {
    const from = this.split(a)
    const to = this.split(b)
    if (!from.key || !to.key) throw new Error('Buckets cannot be renamed')
    const st = await this.stat(a)
    for (const k of st.dir ? await this.keys(from.bucket, from.key + '/') : [from.key]) {
      await this.copy(from.bucket, k, to.bucket, st.dir ? to.key + '/' + k.slice(from.key.length + 1) : to.key)
      await this.del(from.bucket, k)
    }
  }

  async put(p: string, body: Buffer | string): Promise<void> {
    const { bucket, key } = this.split(p)
    if (!key) throw new Error('Select a bucket first')
    await xmlOf(await this.call('PUT', bucket, key, { body }))
  }

  async putFile(p: string, file: string): Promise<void> {
    const { bucket, key } = this.split(p)
    if (!key) throw new Error('Select a bucket first')
    const size = (await fs.promises.stat(file)).size
    if (size <= this.partSize) return void (await xmlOf(await this.call('PUT', bucket, key, { file })))
    await this.multipart(bucket, key, file, size)
  }

  private async multipart(bucket: string, key: string, file: string, size: number): Promise<void> {
    const started = await xmlOf(await this.call('POST', bucket, key, { query: { uploads: '' } }))
    const uploadId = text(started, 'UploadId')
    try {
      const etags: string[] = []
      for (const part of partsOf(size, this.partSize)) {
        const query = { partNumber: String(part.n), uploadId }
        const res = await ok(await this.call('PUT', bucket, key, { query, file, range: part }), [200])
        res.resume()
        etags.push(header(res, 'etag'))
      }
      const parts = etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join('')
      const body = `<CompleteMultipartUpload>${parts}</CompleteMultipartUpload>`
      const xml = await xmlOf(await this.call('POST', bucket, key, { query: { uploadId }, body }), [200])
      if (/<Error[\s>]/.test(xml)) throw s3Error(500, xml)
    } catch (error) {
      await this.call('DELETE', bucket, key, { query: { uploadId } }).then(
        r => r.resume(),
        () => {},
      )
      throw error
    }
  }

  async get(p: string, start = 0): Promise<Readable> {
    const { bucket, key } = this.split(p)
    const headers = rangeFrom(start)
    return ok(await this.call('GET', bucket, key, { headers }), [200, 206])
  }

  /** a presigned GET URL (SigV4 allows at most 7 days) */
  async link(p: string, seconds: number): Promise<string> {
    const { bucket, key } = this.split(p)
    if (!key) throw new Error('Select a file first')
    const expires = Math.min(Math.max(Number(seconds) || 3600, 1), 604800)
    return presign({ url: this.urlFor(bucket, key), region: this.cfg.region, ...(await this.credentials()), expires })
  }
}

/** `found` when the answer is 200, otherwise the error */
function statusOf(res: IncomingMessage, p: string, found: Stat): Stat {
  if (res.statusCode === 200) return found
  throw res.statusCode === 404 ? notFound(p) : s3Error(res.statusCode ?? 0, '')
}

function listedFiles(xml: string, prefix: string): Entry[] {
  return blocks(xml, 'Contents')
    .filter(c => text(c, 'Key') !== prefix)
    .map(c => ({
      ...{ name: text(c, 'Key').slice(prefix.length), dir: false },
      ...{ size: Number(val(c, 'Size')) || 0, mtime: mtimeOf(val(c, 'LastModified')) },
    }))
}

const listedFolders = (xml: string, prefix: string): Entry[] =>
  blocks(xml, 'CommonPrefixes').map(c => ({ name: text(c, 'Prefix').slice(prefix.length, -1), dir: true }))

export function s3(config: S3Config, creds: CredentialSource): Backend {
  return new S3(config, creds)
}

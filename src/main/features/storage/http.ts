// HTTP for the storage protocols, without dependencies: requests, bodies, hashes, URL encoding and the bits of XML
// the services answer with.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http, { type IncomingMessage, type OutgoingHttpHeaders } from 'node:http'
import https from 'node:https'
import type { Readable } from 'node:stream'
import { storageError, type StorageError } from './backend'

export type Headers = Record<string, string>
export type Body = string | Buffer | Readable | undefined

export const sha = (data: string | Buffer): string => crypto.createHash('sha256').update(data).digest('hex')
export const hmac = (key: string | Buffer, data: string): Buffer =>
  crypto.createHmac('sha256', key).update(data).digest()

/** RFC 3986 encoding (what AWS signs) */
export const enc = (s: string): string =>
  encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
export const encPath = (p: string): string => p.split('/').map(enc).join('/')
export const qs = (query: Record<string, string>): string =>
  Object.keys(query)
    .sort()
    .map(k => enc(k) + '=' + enc(query[k] ?? ''))
    .join('&')

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }
const decodeEntity = (e: string): string =>
  ENTITIES[e.toLowerCase()] ?? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
export const decodeXml = (s: string): string =>
  s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_m, e) => decodeEntity(e))

/** the contents of every <tag> (any namespace prefix) */
export const blocks = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'g'))].map(
    m => m[1] ?? '',
  )

/** the text of the first <tag>, undefined when there is none */
export function val(xml: string, tag: string): string | undefined {
  const b = blocks(xml, tag)[0]
  return b === undefined ? undefined : decodeXml(b.replace(/^<!\[CDATA\[|\]\]>$/g, ''))
}

/** the text of the first <tag>, '' when there is none */
export const text = (xml: string, tag: string): string => val(xml, tag) ?? ''

export interface Range {
  start: number
  end: number
}

export const hashFile = (file: string, range: Partial<Range> = {}): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file, range)
      .on('data', chunk => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject)
  })

export const readAll = (res: Readable): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    res.on('data', (chunk: Buffer) => chunks.push(chunk))
    res.on('end', () => resolve(Buffer.concat(chunks)))
    res.on('error', reject)
  })

export const readText = async (res: Readable): Promise<string> => (await readAll(res)).toString()

const isStream = (body: Body): body is Readable => !!body && typeof (body as Readable).pipe === 'function'

// eslint-disable-next-line max-params -- the order of http.request: method, URL, headers, body, agent
export function request(
  method: string,
  url: string,
  headers: OutgoingHttpHeaders,
  body?: Body,
  agent?: http.Agent,
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const req = (u.protocol === 'https:' ? https : http).request(u, { method, headers, timeout: 30000, agent }, resolve)
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('Connection timed out')))
    if (isStream(body)) {
      body.on('error', error => req.destroy(error))
      body.pipe(req)
    } else req.end(body)
  })
}

/** the length of what is sent: a file (or a range of it), or a body */
export async function lengthOf(file: string | undefined, range: Range | undefined, body: Body): Promise<number> {
  if (range) return range.end - range.start + 1
  if (file) return (await fs.promises.stat(file)).size
  return typeof body === 'string' || Buffer.isBuffer(body) ? Buffer.byteLength(body) : 0
}

/** the response when its status is one of `codes`; otherwise the error made of its body */
export async function expect(
  res: IncomingMessage,
  codes: number[],
  error: (status: number, body: string) => StorageError,
): Promise<IncomingMessage> {
  if (codes.includes(res.statusCode ?? 0)) return res
  throw error(res.statusCode ?? 0, await readText(res))
}

/** a header that may be repeated, as a list */
export const headerList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : [value].flat()

/** a Range header from a byte offset (none from 0) */
export const rangeFrom = (start: number, name = 'range'): Headers => (start ? { [name]: `bytes=${start}-` } : {})

export const header = (res: IncomingMessage, name: string): string => String(res.headers[name] ?? '')

/** the error of an HTTP status: an authentication failure, missing (ENOENT) or another failure (EIO) */
export function statusError(status: number, auth: boolean, message: string): StorageError {
  return storageError(
    auth ? `Authentication failure${message ? ': ' + message : ''}` : message,
    status === 404 ? 'ENOENT' : 'EIO',
    status,
  )
}

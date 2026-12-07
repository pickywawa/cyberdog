// Azure Files (REST): shares, directories and files, written in ranges of at most 4 MiB.
import fs from 'node:fs'
import type { Readable } from 'node:stream'
import { DIR, notFound, partsOf, splitRoot, type Backend, type Entry, type Stat } from './backend'
import { blocks, encPath, rangeFrom, text, val } from './http'
import { AzureHttp, azError, done, ok, textOf, type AzureConfig, type AzureCredentials } from './azure-http'

/** the headers every file or directory creation needs from version 2019-02-02 on */
const CREATE = {
  'x-ms-file-permission': 'inherit',
  'x-ms-file-attributes': 'None',
  'x-ms-file-creation-time': 'now',
  'x-ms-file-last-write-time': 'now',
}

const mtimeOf = (xml: string) => ({
  mtime: Date.parse(val(xml, 'LastWriteTime') || val(xml, 'Last-Modified') || '') || 0,
})

const modified = (headers: Record<string, unknown>) => Date.parse(String(headers['last-modified'] ?? '')) || 0
const missing = (p: string, status = 0) => (status === 404 ? notFound(p) : azError(status, ''))

interface FilePart {
  path: string
  start: number
  end: number
}

function listed(xml: string, share: string): Entry[] {
  if (!share) return blocks(xml, 'Share').map(b => ({ name: text(b, 'Name'), dir: true, ...mtimeOf(b) }))
  return [
    ...blocks(xml, 'File').map(b => ({
      ...{ name: text(b, 'Name'), dir: false, size: Number(val(b, 'Content-Length')) || 0 },
      ...mtimeOf(b),
    })),
    ...blocks(xml, 'Directory').map(b => ({ name: text(b, 'Name'), dir: true, ...mtimeOf(b) })),
  ]
}

class AzureFiles implements Backend {
  private readonly http: AzureHttp
  private readonly range: number

  constructor(
    private readonly cfg: AzureConfig,
    creds: AzureCredentials,
  ) {
    const intent: Record<string, string> = creds.tokenProvider ? { 'x-ms-file-request-intent': 'backup' } : {}
    this.http = new AzureHttp(cfg, creds, '2022-11-02', intent)
    this.range = cfg.partSize || 4 * 1024 * 1024
  }

  private split(p: string): { share: string; key: string } {
    const { root, key } = splitRoot(p, this.cfg.container ?? '')
    return { share: root, key }
  }

  private call(...args: Parameters<AzureHttp['call']>) {
    return this.http.call(...args)
  }

  private async create(share: string, key: string, size: number): Promise<void> {
    const headers = { ...CREATE, 'x-ms-type': 'file', 'x-ms-content-length': String(size) }
    await done(await this.call('PUT', share, key, { headers }), [201])
  }

  /** writes a range: bytes of `data`, or a part of a file */
  private async writeRange(share: string, key: string, chunk: { at: number; data?: Buffer; file?: FilePart }) {
    const { at, data, file } = chunk
    const end = at + (file ? file.end - file.start : (data?.length ?? 0) - 1)
    const headers = { 'x-ms-range': `bytes=${at}-${end}`, 'x-ms-write': 'update' }
    const range = file && { start: file.start, end: file.end }
    const call = { query: { comp: 'range' }, headers, body: data, file: file?.path, range }
    await done(await this.call('PUT', share, key, call), [201])
  }

  async ping(): Promise<void> {
    const { share } = this.split('/')
    const query: Record<string, string> = share ? { restype: 'share' } : { comp: 'list', maxresults: '1' }
    await done(await this.call('GET', share, '', { query }), [200])
  }

  async stat(p: string): Promise<Stat> {
    const { share, key } = this.split(p)
    if (!share || (!key && this.cfg.container)) return DIR
    if (!key) {
      const res = await this.call('GET', share, '', { query: { restype: 'share' } })
      res.resume()
      if (res.statusCode === 200) return DIR
      throw missing(p, res.statusCode)
    }
    const file = await this.call('HEAD', share, key)
    file.resume()
    if (file.statusCode === 200)
      return { dir: false, size: Number(file.headers['content-length']) || 0, mtime: modified(file.headers) }
    if (file.statusCode !== 404) throw azError(file.statusCode ?? 0, '')
    const dir = await this.call('HEAD', share, key, { query: { restype: 'directory' } })
    dir.resume()
    if (dir.statusCode === 200) return { dir: true, mtime: modified(dir.headers) }
    throw missing(p, dir.statusCode)
  }

  async list(p: string): Promise<Entry[]> {
    const { share, key } = this.split(p)
    const out: Entry[] = []
    let marker: string | undefined
    do {
      const page: Record<string, string> = marker ? { marker } : {}
      const query = share
        ? { restype: 'directory', comp: 'list', include: 'Timestamps', ...page }
        : { comp: 'list', ...page }
      const xml = await textOf(await this.call('GET', share, key, { query }), [200])
      out.push(...listed(xml, share))
      marker = val(xml, 'NextMarker') || undefined
    } while (marker)
    return out
  }

  async mkdir(p: string): Promise<void> {
    const { share, key } = this.split(p)
    if (!share) throw new Error('Select a share first')
    if (!key) return done(await this.call('PUT', share, '', { query: { restype: 'share' } }), [201])
    await done(await this.call('PUT', share, key, { query: { restype: 'directory' }, headers: CREATE }), [201])
  }

  async remove(p: string, dir?: boolean): Promise<void> {
    const { share, key } = this.split(p)
    if (!share) throw new Error('Select a share first')
    if (!key) return done(await this.call('DELETE', share, '', { query: { restype: 'share' } }), [202])
    await done(await this.call('DELETE', share, key, dir ? { query: { restype: 'directory' } } : {}), [202])
  }

  async move(a: string, b: string): Promise<void> {
    const from = this.split(a)
    const to = this.split(b)
    if (!from.key || !to.key || from.share !== to.share)
      throw new Error('Only files and folders of the same share can be moved')
    const headers = { 'x-ms-file-rename-source': `/${from.share}/${encPath(from.key)}` }
    await done(await this.call('PUT', to.share, to.key, { query: { comp: 'rename' }, headers }), [200])
  }

  async put(p: string, body: Buffer | string): Promise<void> {
    const { share, key } = this.split(p)
    if (!key) throw new Error('Select a share first')
    const data = Buffer.from(body)
    await this.create(share, key, data.length)
    for (let at = 0; at < data.length; at += this.range)
      await this.writeRange(share, key, { at, data: data.subarray(at, at + this.range) })
  }

  async putFile(p: string, file: string): Promise<void> {
    const { share, key } = this.split(p)
    if (!key) throw new Error('Select a share first')
    const size = (await fs.promises.stat(file)).size
    await this.create(share, key, size)
    for (const part of partsOf(size, this.range))
      await this.writeRange(share, key, { at: part.start, file: { path: file, start: part.start, end: part.end } })
  }

  async get(p: string, start = 0): Promise<Readable> {
    const { share, key } = this.split(p)
    const headers = rangeFrom(start, 'x-ms-range')
    return ok(await this.call('GET', share, key, { headers }), [200, 206])
  }
}

export function azureFiles(cfg: AzureConfig, creds: AzureCredentials): Backend {
  return new AzureFiles(cfg, creds)
}

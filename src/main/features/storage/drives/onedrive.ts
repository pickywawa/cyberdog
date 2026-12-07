// OneDrive (Microsoft Graph, personal and work accounts): large files in upload sessions.
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { notFound, partsOf, type Backend, type Entry, type Stat } from '../backend'
import { rangeFrom, readAll } from '../http'
import type { TokenSource } from '../oauth'
import { agentFor } from '../proxy'
import { DriveClient, encPath, type DriveConfig, type Send } from './drive-client'

const posix = path.posix
const SMALL = 4 * 1024 * 1024
const SELECT = '$select=name,size,lastModifiedDateTime,folder,file'
const REPLACE = { item: { '@microsoft.graph.conflictBehavior': 'replace' } }
const OCTETS = { 'content-type': 'application/octet-stream' }

interface Item {
  name: string
  size?: number
  lastModifiedDateTime?: string
  folder?: object
}

const entry = (e: Item): Entry => ({
  ...{ name: e.name, dir: !!e.folder, size: e.size || 0 },
  mtime: Date.parse(e.lastModifiedDateTime ?? '') || 0,
})

class OneDrive implements Backend {
  private readonly http: DriveClient
  private readonly g: string
  /** chunks must be multiples of 320 KiB */
  private readonly chunk: number

  constructor(cfg: DriveConfig, token: TokenSource) {
    this.http = new DriveClient(token, agentFor({ proxy: cfg.proxy }, 'https:'))
    this.g = cfg.api || 'https://graph.microsoft.com/v1.0'
    this.chunk = cfg.partSize || 10 * 1024 * 1024
  }

  private item(p: string): string {
    return p === '/' ? `${this.g}/me/drive/root` : `${this.g}/me/drive/root:${encPath(p)}`
  }

  private children(p: string): string {
    return p === '/' ? `${this.g}/me/drive/root/children` : `${this.item(p)}:/children`
  }

  private async checked<T>(res: IncomingMessage, p: string, codes: number[]): Promise<T> {
    if (res.statusCode !== 404) return this.http.json<T>(res, codes)
    await readAll(res)
    throw notFound(p)
  }

  async ping(): Promise<void> {
    await this.http.json(await this.http.send('GET', `${this.g}/me/drive?$select=id`))
  }

  async stat(p: string): Promise<Stat> {
    return entry(await this.checked<Item>(await this.http.send('GET', `${this.item(p)}?${SELECT}`), p, [200]))
  }

  async list(p: string): Promise<Entry[]> {
    const out: Entry[] = []
    let url: string | undefined = `${this.children(p)}?$top=200&${SELECT}`
    while (url) {
      const page: { value: Item[]; '@odata.nextLink'?: string } = await this.checked(
        await this.http.send('GET', url),
        p,
        [200],
      )
      out.push(...page.value.map(entry))
      url = page['@odata.nextLink']
    }
    return out
  }

  async mkdir(p: string): Promise<void> {
    const body = { name: posix.basename(p), folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }
    await this.http.json(await this.http.send('POST', this.children(posix.dirname(p)), { body }), [201])
  }

  async remove(p: string): Promise<void> {
    ;(await this.http.ok(await this.http.send('DELETE', this.item(p)), [204])).resume()
  }

  async move(a: string, b: string): Promise<void> {
    const parent = posix.dirname(b)
    const body = { name: posix.basename(b), parentReference: { path: '/drive/root:' + (parent === '/' ? '' : parent) } }
    await this.http.json(await this.http.send('PATCH', this.item(a), { body }))
  }

  private async putSmall(p: string, content: Pick<Send, 'body' | 'file'>): Promise<void> {
    await this.http.json(
      await this.http.send('PUT', `${this.item(p)}:/content`, { ...content, headers: OCTETS }),
      [200, 201],
    )
  }

  private async uploadUrl(p: string): Promise<string> {
    const session = await this.http.json<{ uploadUrl: string }>(
      await this.http.send('POST', `${this.item(p)}:/createUploadSession`, { body: REPLACE }),
    )
    return session.uploadUrl
  }

  async put(p: string, body: Buffer | string): Promise<void> {
    const data = Buffer.from(body)
    if (data.length <= SMALL) return this.putSmall(p, { body: data })
    const url = await this.uploadUrl(p)
    for (let at = 0; at < data.length; at += this.chunk) {
      const chunk = data.subarray(at, at + this.chunk)
      const headers = { 'content-range': `bytes ${at}-${at + chunk.length - 1}/${data.length}` }
      await this.http.json(await this.http.send('PUT', url, { auth: false, body: chunk, headers }), [200, 201, 202])
    }
  }

  async putFile(p: string, file: string): Promise<void> {
    const size = (await fs.promises.stat(file)).size
    if (size <= SMALL) return this.putSmall(p, { file })
    const url = await this.uploadUrl(p)
    for (const part of partsOf(size, this.chunk)) {
      const headers = { 'content-range': `bytes ${part.start}-${part.end}/${size}` }
      await this.http.json(
        await this.http.send('PUT', url, { auth: false, file, range: part, headers }),
        [200, 201, 202],
      )
    }
  }

  /** /content answers 302 to a pre-authenticated URL that must be fetched without the bearer token */
  async get(p: string, start = 0): Promise<Readable> {
    let res = await this.http.send('GET', `${this.item(p)}:/content`)
    if (res.statusCode === 302 || res.statusCode === 301) {
      res.resume()
      const headers = rangeFrom(start)
      res = await this.http.send('GET', String(res.headers.location), { auth: false, headers })
    } else if (res.statusCode === 404) throw notFound(p)
    return this.http.ok(res, [200, 206])
  }
}

export function onedrive(cfg: DriveConfig, token: TokenSource): Backend {
  return new OneDrive(cfg, token)
}

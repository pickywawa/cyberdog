// Dropbox (API v2): large files in upload sessions.
import fs from 'node:fs'
import type { Readable } from 'node:stream'
import { notFound, partsOf, type Backend, type Entry, type Stat, type StorageError } from '../backend'
import type { TokenSource } from '../oauth'
import { agentFor } from '../proxy'
import { ascii, DriveClient, type DriveConfig, type JsonBody, type Send } from './drive-client'

interface DropboxEntry {
  '.tag': string
  name: string
  size?: number
  server_modified?: string
  client_modified?: string
}

interface Listing {
  entries: DropboxEntry[]
  has_more: boolean
  cursor: string
}

const entry = (e: DropboxEntry): Entry => ({
  ...{ name: e.name, dir: e['.tag'] === 'folder', size: e.size || 0 },
  mtime: Date.parse(e.server_modified || e.client_modified || '') || 0,
})

/** Dropbox names the root '' */
const dp = (p: string) => (p === '/' ? '' : p)
const arg = (a: JsonBody) => ({
  'dropbox-api-arg': ascii(JSON.stringify(a)),
  'content-type': 'application/octet-stream',
})
const commit = (p: string) => ({ path: dp(p), mode: 'overwrite', mute: true })

class Dropbox implements Backend {
  private readonly http: DriveClient
  private readonly api: string
  private readonly content: string
  private readonly chunk: number
  private readonly single: number

  constructor(cfg: DriveConfig, token: TokenSource) {
    this.http = new DriveClient(token, agentFor({ proxy: cfg.proxy }, 'https:'))
    this.api = cfg.api || 'https://api.dropboxapi.com'
    this.content = cfg.content || 'https://content.dropboxapi.com'
    this.chunk = cfg.partSize || 32 * 1024 * 1024
    this.single = cfg.singleMax || 100 * 1024 * 1024
  }

  private async rpc<T = JsonBody>(name: string, args?: JsonBody): Promise<T> {
    return this.http.json<T>(await this.http.send('POST', `${this.api}/2/${name}`, { body: args }))
  }

  private async upload(p: string, options: Send): Promise<void> {
    const url = `${this.content}/2/files/upload`
    await this.http.json(await this.http.send('POST', url, { headers: arg(commit(p)), ...options }))
  }

  async ping(): Promise<void> {
    await this.rpc('users/get_current_account')
  }

  async stat(p: string): Promise<Stat> {
    if (p === '/') return { dir: true }
    try {
      return entry(await this.rpc<DropboxEntry>('files/get_metadata', { path: dp(p) }))
    } catch (error) {
      throw (error as StorageError).code === 'ENOENT' ? notFound(p) : error
    }
  }

  async list(p: string): Promise<Entry[]> {
    const out: Entry[] = []
    let r = await this.rpc<Listing>('files/list_folder', { path: dp(p), limit: 2000 })
    out.push(...r.entries.map(entry))
    while (r.has_more) {
      r = await this.rpc<Listing>('files/list_folder/continue', { cursor: r.cursor })
      out.push(...r.entries.map(entry))
    }
    return out
  }

  async mkdir(p: string): Promise<void> {
    await this.rpc('files/create_folder_v2', { path: dp(p), autorename: false })
  }

  async remove(p: string): Promise<void> {
    await this.rpc('files/delete_v2', { path: dp(p) })
  }

  async move(a: string, b: string): Promise<void> {
    await this.rpc('files/move_v2', { from_path: dp(a), to_path: dp(b), autorename: false })
  }

  put(p: string, body: Buffer | string): Promise<void> {
    return this.upload(p, { body: Buffer.from(body) })
  }

  async putFile(p: string, file: string): Promise<void> {
    const size = (await fs.promises.stat(file)).size
    if (size <= this.single) return this.upload(p, { file })
    const startUrl = `${this.content}/2/files/upload_session/start`
    const start = await this.http.json<{ session_id: string }>(
      await this.http.send('POST', startUrl, { headers: arg({ close: false }), body: Buffer.alloc(0) }),
    )
    const parts = partsOf(size, this.chunk)
    for (const part of parts) {
      const cursor = { session_id: start.session_id, offset: part.start }
      if (part === parts.at(-1)) {
        const headers = arg({ cursor, commit: commit(p) })
        const url = `${this.content}/2/files/upload_session/finish`
        await this.http.json(await this.http.send('POST', url, { headers, file, range: part }))
      } else {
        const url = `${this.content}/2/files/upload_session/append_v2`
        const res = await this.http.send('POST', url, { headers: arg({ cursor, close: false }), file, range: part })
        ;(await this.http.ok(res, [200])).resume()
      }
    }
  }

  async get(p: string, start = 0): Promise<Readable> {
    const headers = { ...arg({ path: dp(p) }), ...(start ? { range: `bytes=${start}-` } : {}) }
    return this.http.ok(await this.http.send('POST', `${this.content}/2/files/download`, { headers }), [200, 206])
  }
}

export function dropbox(cfg: DriveConfig, token: TokenSource): Backend {
  return new Dropbox(cfg, token)
}

// Google Drive (API v3): paths resolved to file ids (cached), Google documents exported as Office files, large files
// in resumable uploads, deletion to the trash.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { notFound, partsOf, storageError, type Backend, type Entry, type Stat, type StorageError } from '../backend'
import type { TokenSource } from '../oauth'
import { agentFor } from '../proxy'
import { DriveClient, enc, exists, type DriveConfig, type JsonBody } from './drive-client'

const posix = path.posix
const FOLDER = 'application/vnd.google-apps.folder'
const OFFICE = 'application/vnd.openxmlformats-officedocument'
const EXPORTS: Record<string, string> = {
  'application/vnd.google-apps.document': `${OFFICE}.wordprocessingml.document`,
  'application/vnd.google-apps.spreadsheet': `${OFFICE}.spreadsheetml.sheet`,
  'application/vnd.google-apps.presentation': `${OFFICE}.presentationml.presentation`,
  'application/vnd.google-apps.drawing': 'application/pdf',
}
const FIELDS = 'id,name,mimeType,size,modifiedTime'
const SMALL = 5 * 1024 * 1024
const OCTETS = { 'content-type': 'application/octet-stream' }

const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

interface File {
  id: string
  name?: string
  mime?: string
  dir: boolean
  size?: number
  mtime?: number
}

interface ApiFile {
  id: string
  name: string
  mimeType: string
  size?: string
  modifiedTime?: string
}

const fileOf = (e: ApiFile): File & Entry => ({
  ...{ id: e.id, name: e.name, mime: e.mimeType, dir: e.mimeType === FOLDER },
  ...{ size: Number(e.size) || 0, mtime: Date.parse(e.modifiedTime ?? '') || 0 },
})

/** a range of the content, read when it is sent */
type Media = (start: number, end: number) => Promise<Buffer>

async function fileRange(file: string, start: number, end: number): Promise<Buffer> {
  const fd = await fs.promises.open(file, 'r')
  try {
    const buf = Buffer.alloc(end - start + 1)
    await fd.read(buf, 0, buf.length, start)
    return buf
  } finally {
    await fd.close()
  }
}

class GoogleDrive implements Backend {
  private readonly http: DriveClient
  private readonly api: string
  private readonly up: string
  /** resumable chunks: multiples of 256 KiB */
  private readonly chunk: number
  private readonly cache = new Map<string, File>([['/', { id: 'root', dir: true }]])

  constructor(cfg: DriveConfig, token: TokenSource) {
    this.http = new DriveClient(token, agentFor({ proxy: cfg.proxy }, 'https:'))
    this.api = cfg.api || 'https://www.googleapis.com/drive/v3'
    this.up = cfg.upload || 'https://www.googleapis.com/upload/drive/v3'
    this.chunk = cfg.partSize || 8 * 1024 * 1024
  }

  private forget(p: string): void {
    for (const k of [...this.cache.keys()]) if (k !== '/' && (k === p || k.startsWith(p + '/'))) this.cache.delete(k)
  }

  private async files(query: string): Promise<Array<File & Entry>> {
    const out: Array<File & Entry> = []
    let pageToken: string | undefined
    do {
      const params = {
        q: query,
        fields: `nextPageToken,files(${FIELDS})`,
        pageSize: '1000',
        ...(pageToken ? { pageToken } : {}),
      }
      const page = await this.http.json<{ files: ApiFile[]; nextPageToken?: string }>(
        await this.http.send('GET', `${this.api}/files?${new URLSearchParams(params)}`),
      )
      out.push(...page.files.map(fileOf))
      pageToken = page.nextPageToken
    } while (pageToken)
    return out
  }

  private async resolve(p: string): Promise<File> {
    const cached = this.cache.get(p)
    if (cached) return cached
    const parent = await this.resolve(posix.dirname(p))
    const query = `name = ${quote(posix.basename(p))} and ${quote(parent.id)} in parents and trashed = false`
    const found = (await this.files(query))[0]
    if (!found) throw notFound(p)
    this.cache.set(p, found)
    return found
  }

  private async metaOf(p: string, mime?: string): Promise<JsonBody> {
    const parent = await this.resolve(posix.dirname(p))
    return { name: posix.basename(p), parents: [parent.id], ...(mime ? { mimeType: mime } : {}) }
  }

  private async existing(p: string): Promise<File | null> {
    return this.resolve(p).catch((error: StorageError) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
  }

  private async writeContent(p: string, size: number, media: Media): Promise<void> {
    const existing = await this.existing(p)
    const meta = existing ? {} : await this.metaOf(p)
    if (size > SMALL) return this.resumable(p, size, media, { existing, meta })
    const data = await media(0, size - 1)
    if (existing) {
      const url = `${this.up}/files/${existing.id}?uploadType=media&fields=id`
      return void (await this.http.json(await this.http.send('PATCH', url, { body: data, headers: OCTETS })))
    }
    const boundary = 'cd' + crypto.randomBytes(12).toString('hex')
    const head = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`
    const body = Buffer.concat([
      Buffer.from(`${head}--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`),
      data,
      Buffer.from(`\r\n--${boundary}--`),
    ])
    const headers = { 'content-type': `multipart/related; boundary=${boundary}` }
    const url = `${this.up}/files?uploadType=multipart&fields=${FIELDS}`
    this.cache.set(p, fileOf(await this.http.json<ApiFile>(await this.http.send('POST', url, { body, headers }))))
  }

  private async resumable(
    p: string,
    size: number,
    media: Media,
    { existing, meta }: { existing: File | null; meta: JsonBody },
  ): Promise<void> {
    const url = `${this.up}/files${existing ? '/' + existing.id : ''}?uploadType=resumable&fields=${FIELDS}`
    const headers = { 'x-upload-content-length': String(size) }
    const start = await this.http.send(existing ? 'PATCH' : 'POST', url, { body: meta, headers })
    ;(await this.http.ok(start, [200])).resume()
    const session = String(start.headers.location)
    for (const part of partsOf(size, this.chunk)) {
      const range = { 'content-range': `bytes ${part.start}-${part.end}/${size}` }
      const body = await media(part.start, part.end)
      const res = await this.http.send('PUT', session, { auth: false, body, headers: range })
      if (res.statusCode === 308) {
        res.resume()
        continue
      }
      const done = await this.http.json<ApiFile>(res, [200, 201])
      if (!existing) this.cache.set(p, fileOf(done))
    }
  }

  async ping(): Promise<void> {
    await this.http.json(await this.http.send('GET', `${this.api}/about?fields=user`))
  }

  async stat(p: string): Promise<Stat> {
    const { dir, size, mtime } = await this.resolve(p)
    return { dir, size, mtime }
  }

  async list(p: string): Promise<Entry[]> {
    const folder = await this.resolve(p)
    if (!folder.dir) throw storageError('Not a directory: ' + p, 'ENOTDIR')
    const out = await this.files(`${quote(folder.id)} in parents and trashed = false`)
    for (const e of out) this.cache.set(posix.join(p, e.name), e)
    return out
  }

  async mkdir(p: string): Promise<void> {
    if (await this.existing(p).catch(() => null)) throw exists(p)
    const body = await this.metaOf(p, FOLDER)
    this.cache.set(
      p,
      fileOf(
        await this.http.json<ApiFile>(await this.http.send('POST', `${this.api}/files?fields=${FIELDS}`, { body })),
      ),
    )
  }

  async remove(p: string): Promise<void> {
    const e = await this.resolve(p)
    await this.http.json(
      await this.http.send('PATCH', `${this.api}/files/${e.id}?fields=id`, { body: { trashed: true } }),
    )
    this.forget(p)
  }

  async move(a: string, b: string): Promise<void> {
    const e = await this.resolve(a)
    const from = await this.resolve(posix.dirname(a))
    const to = await this.resolve(posix.dirname(b))
    const params = new URLSearchParams({ addParents: to.id, removeParents: from.id, fields: 'id' })
    await this.http.json(
      await this.http.send('PATCH', `${this.api}/files/${e.id}?${params}`, { body: { name: posix.basename(b) } }),
    )
    this.forget(a)
    this.forget(b)
  }

  put(p: string, body: Buffer | string): Promise<void> {
    const data = Buffer.from(body)
    return this.writeContent(p, data.length, async (a, b) => data.subarray(a, b + 1))
  }

  async putFile(p: string, file: string): Promise<void> {
    const size = (await fs.promises.stat(file)).size
    await this.writeContent(p, size, (a, b) => fileRange(file, a, b))
  }

  async get(p: string, start = 0): Promise<Readable> {
    const e = await this.resolve(p)
    if (e.dir) throw storageError('Is a directory: ' + p, 'EISDIR')
    const exported = EXPORTS[e.mime ?? '']
    const url = exported
      ? `${this.api}/files/${e.id}/export?mimeType=${enc(exported)}`
      : `${this.api}/files/${e.id}?alt=media`
    return this.http.ok(
      await this.http.send('GET', url, { headers: start ? { range: `bytes=${start}-` } : {} }),
      [200, 206],
    )
  }
}

export function gdrive(cfg: DriveConfig, token: TokenSource): Backend {
  return new GoogleDrive(cfg, token)
}

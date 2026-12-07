// Azure Blob Storage: containers as top-level folders (or one fixed container), "folders" as name prefixes, large
// files in blocks.
import fs from 'node:fs'
import type { Readable } from 'node:stream'
import { DIR, notFound, PART, partsOf, splitRoot, type Backend, type Entry, type Stat } from './backend'
import { blocks, rangeFrom, text, val } from './http'
import { AZ_VERSION, AzureHttp, azError, done, ok, textOf, type AzureConfig, type AzureCredentials } from './azure-http'

const BLOB = { 'x-ms-blob-type': 'BlockBlob' }
const mtimeOf = (date: string | undefined) => Date.parse(date ?? '') || 0
const LIST = { restype: 'container', comp: 'list' }

class AzureBlob implements Backend {
  private readonly http: AzureHttp
  private readonly partSize: number

  constructor(
    private readonly cfg: AzureConfig,
    private readonly creds: AzureCredentials,
  ) {
    this.http = new AzureHttp(cfg, creds)
    this.partSize = cfg.partSize || PART
  }

  private split(p: string): { container: string; key: string } {
    const { root, key } = splitRoot(p, this.cfg.container ?? '')
    return { container: root, key }
  }

  private call(...args: Parameters<AzureHttp['call']>) {
    return this.http.call(...args)
  }

  /** every page of a listing */
  private async pages(container: string, query: Record<string, string>): Promise<string[]> {
    const out: string[] = []
    let marker: string | undefined
    do {
      const xml = await textOf(
        await this.call('GET', container, '', { query: { ...query, ...(marker ? { marker } : {}) } }),
        [200],
      )
      out.push(xml)
      marker = val(xml, 'NextMarker') || undefined
    } while (marker)
    return out
  }

  private async blobKeys(container: string, prefix: string): Promise<string[]> {
    return (await this.pages(container, { ...LIST, prefix })).flatMap(xml =>
      blocks(xml, 'Blob').map(b => text(b, 'Name')),
    )
  }

  /** a server-side copy, waited for */
  private async copy(container: string, key: string, toContainer: string, toKey: string): Promise<void> {
    const headers = { 'x-ms-copy-source': this.http.urlOf(container, key).href }
    const res = await ok(await this.call('PUT', toContainer, toKey, { headers }), [202])
    res.resume()
    let status = res.headers['x-ms-copy-status']
    for (let i = 0; status === 'pending' && i < 600; i++) {
      await new Promise(resolve => setTimeout(resolve, 500))
      const head = await this.call('HEAD', toContainer, toKey)
      head.resume()
      status = head.headers['x-ms-copy-status']
    }
    if (status && status !== 'success') throw new Error('Copy failed: ' + status)
  }

  async ping(): Promise<void> {
    const { container } = this.split('/')
    const query = container ? { ...LIST, maxresults: '1' } : { comp: 'list', maxresults: '1' }
    await done(await this.call('GET', container, '', { query }), [200])
  }

  async stat(p: string): Promise<Stat> {
    const { container, key } = this.split(p)
    if (!container || (!key && this.cfg.container)) return DIR
    if (!key) return this.statContainer(p, container)
    const res = await this.call('HEAD', container, key)
    res.resume()
    if (res.statusCode === 200)
      return {
        dir: false,
        size: Number(res.headers['content-length']) || 0,
        mtime: mtimeOf(res.headers['last-modified']),
      }
    if (res.statusCode !== 404) throw azError(res.statusCode ?? 0, '')
    const query = { ...LIST, prefix: key + '/', maxresults: '1' }
    if (blocks(await textOf(await this.call('GET', container, '', { query }), [200]), 'Blob').length) return DIR
    throw notFound(p)
  }

  private async statContainer(p: string, container: string): Promise<Stat> {
    const res = await this.call('GET', container, '', { query: { ...LIST, maxresults: '1' } })
    res.resume()
    if (res.statusCode === 200) return DIR
    throw res.statusCode === 404 ? notFound(p) : azError(res.statusCode ?? 0, '')
  }

  async list(p: string): Promise<Entry[]> {
    const { container, key } = this.split(p)
    if (!container) return this.containers()
    const prefix = key ? key + '/' : ''
    const out: Entry[] = []
    for (const xml of await this.pages(container, { ...LIST, prefix, delimiter: '/' })) {
      for (const b of blocks(xml, 'Blob')) {
        const name = text(b, 'Name')
        if (name === prefix) continue
        const size = Number(val(b, 'Content-Length')) || 0
        out.push({ name: name.slice(prefix.length), dir: false, size, mtime: mtimeOf(val(b, 'Last-Modified')) })
      }
      for (const b of blocks(xml, 'BlobPrefix')) out.push({ name: text(b, 'Name').slice(prefix.length, -1), dir: true })
    }
    return out
  }

  private async containers(): Promise<Entry[]> {
    return (await this.pages('', { comp: 'list' })).flatMap(xml =>
      blocks(xml, 'Container').map(c => ({
        name: text(c, 'Name'),
        dir: true,
        mtime: mtimeOf(val(c, 'Last-Modified')),
      })),
    )
  }

  async mkdir(p: string): Promise<void> {
    const { container, key } = this.split(p)
    if (!container) throw new Error('Select a container first')
    if (key) return done(await this.call('PUT', container, key + '/', { headers: BLOB }), [201])
    await done(await this.call('PUT', container, '', { query: { restype: 'container' } }), [201])
  }

  async remove(p: string, dir?: boolean): Promise<void> {
    const { container, key } = this.split(p)
    if (!container) throw new Error('Select a container first')
    if (!key) return done(await this.call('DELETE', container, '', { query: { restype: 'container' } }), [202])
    await done(await this.call('DELETE', container, dir ? key + '/' : key), [202, 404])
  }

  async move(a: string, b: string): Promise<void> {
    const from = this.split(a)
    const to = this.split(b)
    if (!from.key || !to.key) throw new Error('Containers cannot be renamed')
    const st = await this.stat(a)
    for (const k of st.dir ? await this.blobKeys(from.container, from.key + '/') : [from.key]) {
      await this.copy(from.container, k, to.container, st.dir ? to.key + '/' + k.slice(from.key.length + 1) : to.key)
      await done(await this.call('DELETE', from.container, k), [202, 404])
    }
  }

  async put(p: string, body: Buffer | string): Promise<void> {
    const { container, key } = this.split(p)
    if (!key) throw new Error('Select a container first')
    await done(await this.call('PUT', container, key, { headers: BLOB, body }), [201])
  }

  async putFile(p: string, file: string): Promise<void> {
    const { container, key } = this.split(p)
    if (!key) throw new Error('Select a container first')
    const size = (await fs.promises.stat(file)).size
    if (size <= this.partSize) return done(await this.call('PUT', container, key, { headers: BLOB, file }), [201])
    const ids: string[] = []
    for (const part of partsOf(size, this.partSize)) {
      const id = Buffer.from(String(part.n).padStart(8, '0')).toString('base64')
      const query = { comp: 'block', blockid: id }
      await done(await this.call('PUT', container, key, { query, file, range: part }), [201])
      ids.push(id)
    }
    const list = ids.map(i => `<Latest>${i}</Latest>`).join('')
    const body = `<?xml version="1.0" encoding="utf-8"?><BlockList>${list}</BlockList>`
    await done(await this.call('PUT', container, key, { query: { comp: 'blocklist' }, body }), [201])
  }

  async get(p: string, start = 0): Promise<Readable> {
    const { container, key } = this.split(p)
    const headers = rangeFrom(start, 'x-ms-range')
    return ok(await this.call('GET', container, key, { headers }), [200, 206])
  }

  /** a read-only service SAS signed with the account key; a SAS-token account gives the blob URL with its token */
  async link(p: string, seconds: number): Promise<string> {
    const { container, key } = this.split(p)
    if (!key) throw new Error('Select a file first')
    if (this.http.sas) return this.http.urlOf(container, key).href
    const { account, secret, token } = this.creds
    if (!account || !secret || token) throw new Error('Shared links are not available with this sign-in method')
    const se = new Date(Date.now() + Math.max(Number(seconds) || 3600, 1) * 1000)
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z')
    const resource = `/blob/${account}/${container}/${key}`
    const fields = ['r', '', se, resource, '', '', '', AZ_VERSION, 'b', '', '', '', '', '', '', '']
    const sig = this.http.signed(fields.join('\n'))
    return this.http.urlOf(container, key, { sv: AZ_VERSION, sr: 'b', sp: 'r', se, sig }).href
  }
}

export function azure(cfg: AzureConfig, creds: AzureCredentials): Backend {
  return new AzureBlob(cfg, creds)
}

// Azure Files storage, against an in-memory server that enforces the protocol rules the backend relies on (creation
// headers, x-ms-type / content-length, ranged writes, rename). SharedKey signing is shared with the blob backend,
// which the Azurite test checks; here only its presence and shape are.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { azureFiles, open } from '../../../src/main/features/storage/object-storage'
import { bodyOf, call, listen, stop } from './storage-harness'

const KEY = Buffer.from('shared-key-for-tests').toString('base64')
const DATE = 'Wed, 28 Oct 2026 10:00:00 GMT'
const CREATE_HEADERS = [
  'x-ms-file-permission',
  'x-ms-file-attributes',
  'x-ms-file-creation-time',
  'x-ms-file-last-write-time',
]

/** share -> (path -> null for a folder, the bytes for a file) */
const shares = new Map<string, Map<string, Buffer | null>>()
const log: string[] = []

class Fail extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}

const props = (size: number) =>
  `<Properties><Content-Length>${size}</Content-Length><LastWriteTime>${DATE}</LastWriteTime></Properties>`

function listShares(): string {
  const items = [...shares.keys()].map(
    n => `<Share><Name>${n}</Name><Properties><Last-Modified>${DATE}</Last-Modified></Properties></Share>`,
  )
  return `<EnumerationResults><Shares>${items.join('')}</Shares><NextMarker/></EnumerationResults>`
}

function listFolder(files: Map<string, Buffer | null>, key: string): string {
  const depth = key ? key.split('/').length + 1 : 1
  const kids = [...files].filter(
    ([k]) => k !== key && (!key || k.startsWith(key + '/')) && k.split('/').length === depth,
  )
  const entries = kids.map(([k, v]) => {
    const name = k.split('/').pop()
    return v === null
      ? `<Directory><Name>${name}</Name>${props(0)}</Directory>`
      : `<File><Name>${name}</Name><FileId>1</FileId>${props(v.length)}</File>`
  })
  return `<EnumerationResults><Entries>${entries.join('')}</Entries><NextMarker/></EnumerationResults>`
}

type Ctx = {
  req: http.IncomingMessage
  res: http.ServerResponse
  h: http.IncomingHttpHeaders
  q: URLSearchParams
  share: string
  key: string
  body: Buffer
}

const done = (res: http.ServerResponse, status: number, text = '') => {
  res.statusCode = status
  res.end(text)
}
const needCreateHeaders = (h: http.IncomingHttpHeaders) => {
  if (!CREATE_HEADERS.every(k => h[k])) throw new Fail(400, 'MissingRequiredHeader')
}

function shareRequest({ req, res, share }: Ctx) {
  if (req.method === 'PUT') {
    shares.set(share, new Map())
    return done(res, 201)
  }
  if (!shares.has(share)) throw new Fail(404, 'ShareNotFound')
  if (req.method === 'DELETE') {
    shares.delete(share)
    return done(res, 202)
  }
  done(res, 200)
}

function folderRequest({ req, res, h, q, key }: Ctx, files: Map<string, Buffer | null>) {
  if (req.method === 'PUT') {
    needCreateHeaders(h)
    if (files.has(key)) throw new Fail(409, 'ResourceAlreadyExists')
    files.set(key, null)
    return done(res, 201)
  }
  if (req.method === 'DELETE') {
    if ([...files.keys()].some(k => k.startsWith(key + '/'))) throw new Fail(409, 'DirectoryNotEmpty')
    files.delete(key)
    return done(res, 202)
  }
  if (q.get('comp') === 'list') return done(res, 200, listFolder(files, key))
  // HEAD on a folder
  if (files.get(key) === null || !key) return done(res, 200)
  throw new Fail(404, 'ResourceNotFound')
}

function rename({ res, h, share, key }: Ctx, files: Map<string, Buffer | null>) {
  const source = decodeURIComponent(String(h['x-ms-file-rename-source'])).replace(`/${share}/`, '')
  if (!files.has(source)) throw new Fail(404, 'ResourceNotFound')
  for (const k of [...files.keys()].filter(k => k === source || k.startsWith(source + '/'))) {
    files.set(key + k.slice(source.length), files.get(k) ?? null)
    files.delete(k)
  }
  done(res, 200)
}

function writeRange({ res, h, key, body }: Ctx, files: Map<string, Buffer | null>) {
  const file = files.get(key)
  if (!Buffer.isBuffer(file)) throw new Error('range written to a file not created')
  const [, from, to] = /bytes=(\d+)-(\d+)/.exec(String(h['x-ms-range'])) ?? []
  if (h['x-ms-write'] !== 'update' || body.length !== Number(to) - Number(from) + 1) throw new Fail(400, 'InvalidRange')
  body.copy(file, Number(from))
  done(res, 201)
}

function fileRequest(ctx: Ctx, files: Map<string, Buffer | null>) {
  const { req, res, h, key } = ctx
  if (req.method === 'PUT') {
    if (h['x-ms-type'] !== 'file') throw new Fail(400, 'InvalidHeaderValue')
    needCreateHeaders(h)
    files.set(key, Buffer.alloc(Number(h['x-ms-content-length'])))
    return done(res, 201)
  }
  if (req.method === 'DELETE') {
    if (!files.delete(key)) throw new Fail(404, 'ResourceNotFound')
    return done(res, 202)
  }
  const file = files.get(key)
  if (!Buffer.isBuffer(file)) throw new Fail(404, 'ResourceNotFound')
  res.setHeader('last-modified', DATE)
  if (req.method === 'HEAD') {
    res.setHeader('content-length', file.length)
    return res.end()
  }
  res.end(file)
}

function handle(ctx: Ctx) {
  const { h, q, share, res } = ctx
  if (!/^SharedKey acct:[A-Za-z0-9+/=]+$/.test(h.authorization || '')) throw new Fail(403, 'AuthenticationFailed')
  if (!h['x-ms-version'] || !h['x-ms-date']) throw new Fail(400, 'MissingRequiredHeader')
  if (!share) return done(res, 200, listShares())
  if (q.get('restype') === 'share') return shareRequest(ctx)
  const files = shares.get(share)
  if (!files) throw new Fail(404, 'ShareNotFound')
  if (q.get('restype') === 'directory') return folderRequest(ctx, files)
  if (q.get('comp') === 'rename') return rename(ctx, files)
  if (q.get('comp') === 'range') return writeRange(ctx, files)
  fileRequest(ctx, files)
}

const server = http.createServer(async (req, res) => {
  const body = await bodyOf(req)
  const u = new URL(req.url ?? '/', 'http://x')
  const [, share = '', ...rest] = decodeURIComponent(u.pathname).split('/')
  log.push(`${req.method} ${u.pathname}${u.search}`)
  try {
    handle({ req, res, h: req.headers, q: u.searchParams, share, key: rest.join('/'), body })
  } catch (error) {
    const fail = error instanceof Fail ? error : new Fail(500, (error as Error).message)
    done(res, fail.status, `<Error><Code>${fail.code}</Code><Message>${fail.code}</Message></Error>`)
  }
})

describe('Azure Files storage', () => {
  let url = ''
  let s: Awaited<ReturnType<typeof open>>
  const tmp = path.join(os.tmpdir(), 'cd-azf-' + process.pid)
  const names = async (dir: string) =>
    ((await call(s, 'readdir', dir)) as Array<{ filename: string }>).map(e => e.filename).sort()

  beforeAll(async () => {
    url = `http://127.0.0.1:${await listen(server)}`
    s = await open({ type: 'azurefiles', url, user: 'acct', bucket: '' }, KEY)
  })
  afterAll(() => {
    stop(server)
    fs.rmSync(tmp, { force: true })
  })

  it('requires the account key', async () => {
    await expect(open({ type: 'azurefiles', url, user: 'acct', bucket: '' }, '')).rejects.toThrow(
      /credentials required/,
    )
  })

  it('creates a share and folders, writes and reads a file', async () => {
    await call(s, 'mkdir', '/docs')
    expect(await names('/')).toEqual(['docs'])
    await call(s, 'mkdir', '/docs/sub')
    await call(s, 'writeFile', '/docs/a b.txt', 'hello world')
    expect(await names('/docs')).toEqual(['a b.txt', 'sub'])
    expect((await call(s, 'stat', '/docs/a b.txt')).size).toBe(11)
    expect((await call(s, 'stat', '/docs/sub')).isDirectory()).toBe(true)
    await expect(call(s, 'stat', '/docs/none')).rejects.toThrow(/No such file/)
    await call(s, 'fastGet', '/docs/a b.txt', tmp)
    expect(fs.readFileSync(tmp, 'utf8')).toBe('hello world')
  })

  it('uploads a large file in ranges of the part size', async () => {
    const before = log.filter(l => l.includes('comp=range')).length
    fs.writeFileSync(tmp, 'x'.repeat(20))
    await azureFiles({ url, container: 'docs', partSize: 8 }, { account: 'acct', secret: KEY }).putFile('/big.bin', tmp)
    expect(shares.get('docs')?.get('big.bin')?.toString()).toBe('x'.repeat(20))
    // three ranges of at most 8 bytes for 20 bytes
    expect(log.filter(l => l.includes('comp=range')).length - before).toBe(3)
  })

  it('renames folders and files, then deletes everything', async () => {
    await call(s, 'rename', '/docs/sub', '/docs/sub2')
    expect((await call(s, 'stat', '/docs/sub2')).isDirectory()).toBe(true)
    await call(s, 'rename', '/docs/a b.txt', '/docs/sub2/a.txt')
    await expect(call(s, 'stat', '/docs/a b.txt')).rejects.toThrow(/No such file/)
    await call(s, 'unlink', '/docs/sub2/a.txt')
    await call(s, 'unlink', '/docs/big.bin')
    await call(s, 'rmdir', '/docs/sub2')
    await call(s, 'rmdir', '/docs')
    expect(await names('/')).toEqual([])
  })
})

// Dropbox, OneDrive and Google Drive, and their OAuth sign-in (PKCE, loopback redirect, refresh with rotation),
// against in-memory mocks of the parts of each API the backends use. No real account was available: the mocks
// follow the providers' documentation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import assert from 'node:assert'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { authorize, tokenSource } from '../../../src/main/features/storage/oauth'
import { open } from '../../../src/main/features/storage/object-storage'
import { bodyOf, call, listen, stop } from './storage-harness'

type Res = http.ServerResponse
type Json = (o: unknown, status?: number, headers?: Record<string, string>) => void
interface GFile {
  id: string
  name: string
  mimeType: string
  parents: string[]
  data?: Buffer
  trashed?: boolean
}
interface GSession {
  meta: { name?: string; mimeType?: string; parents?: string[] }
  data: Buffer
  existing?: GFile
}

const sha = (x: string) => crypto.createHash('sha256').update(x).digest('base64url')
const tmp = path.join(os.tmpdir(), 'cd-drive-' + process.pid)
afterAll(() => {
  fs.rmSync(tmp, { force: true })
  fs.rmSync(tmp + '2', { force: true })
})

const get = (url: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) =>
    http
      .get(url, async res => resolve({ status: res.statusCode ?? 0, body: String(await bodyOf(res)) }))
      .on('error', reject),
  )
const text = async (stream: AsyncIterable<unknown>) => {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString()
}
/** answers a Range request from its start */
function sendRange(req: http.IncomingMessage, res: Res, data: Buffer | undefined) {
  const start = /bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1]
  res.statusCode = start ? 206 : 200
  res.end(start ? data?.subarray(Number(start)) : data)
}
/** the "bytes a-z/total" of a Content-Range */
const contentRange = (req: http.IncomingMessage) => {
  const [, from = 0, to = 0, total = 0] = (
    /bytes (\d+)-(\d+)\/(\d+)/.exec(String(req.headers['content-range'])) ?? []
  ).map(Number)
  return { from, to, total }
}

// ---- the token endpoint: every access token issued stays valid, as with the real providers ----
const oauthState = { access: 'access-1', refresh: 'refresh-1', refreshCount: 0, challenge: '' }
const valid = new Set<string>()
function resetTokens() {
  Object.assign(oauthState, { access: 'access-1', refresh: 'refresh-1', refreshCount: 0 })
}
function token(body: Buffer, json: Json) {
  const p = new URLSearchParams(body.toString())
  if (p.get('grant_type') === 'authorization_code') {
    if (sha(p.get('code_verifier') ?? '') !== oauthState.challenge || p.get('code') !== 'the-code')
      return json({ error: 'invalid_grant' }, 400)
    valid.add(oauthState.access)
    return json({ access_token: oauthState.access, refresh_token: oauthState.refresh, expires_in: 1 })
  }
  if (p.get('refresh_token') !== oauthState.refresh)
    return json({ error: 'invalid_grant', error_description: 'bad refresh token' }, 400)
  oauthState.refreshCount++
  oauthState.access = 'access-' + (oauthState.refreshCount + 1)
  oauthState.refresh = 'refresh-' + (oauthState.refreshCount + 1)
  valid.add(oauthState.access)
  return json({ access_token: oauthState.access, refresh_token: oauthState.refresh, expires_in: 3600 })
}

// ---- Dropbox ----
const dropboxFiles = new Map<string, Buffer | null>()
let dropboxPending: Array<[string, Buffer | null]> = []
let dropboxSession = Buffer.alloc(0)
function dropbox(req: http.IncomingMessage, res: Res, name: string, body: Buffer, json: Json) {
  const header = req.headers['dropbox-api-arg']
  const arg = header ? JSON.parse(String(header)) : body.length ? JSON.parse(body.toString()) : {}
  const meta = (p: string, v: Buffer | null | undefined) => ({
    '.tag': v === null ? 'folder' : 'file',
    name: path.posix.basename(p),
    path_display: p,
    size: v?.length,
    server_modified: '2026-10-28T10:00:00Z',
  })
  const conflict = () => json({ error_summary: 'path/not_found/..' }, 409)
  const moveTree = (from: string, to: string) => {
    for (const k of [...dropboxFiles.keys()])
      if (k === from || k.startsWith(from + '/')) {
        dropboxFiles.set(to + k.slice(from.length), dropboxFiles.get(k) ?? null)
        dropboxFiles.delete(k)
      }
  }
  switch (name) {
    case 'users/get_current_account':
      return json({ account_id: 'x' })
    case 'files/list_folder': {
      const all = [...dropboxFiles].filter(([k]) => path.posix.dirname(k) === (arg.path || '/'))
      dropboxPending = all.slice(2)
      return json({ entries: all.slice(0, 2).map(([k, v]) => meta(k, v)), cursor: 'c1', has_more: all.length > 2 })
    }
    case 'files/list_folder/continue':
      return json({ entries: dropboxPending.map(([k, v]) => meta(k, v)), cursor: 'c2', has_more: false })
    case 'files/get_metadata':
      return dropboxFiles.has(arg.path) ? json(meta(arg.path, dropboxFiles.get(arg.path))) : conflict()
    case 'files/create_folder_v2':
      dropboxFiles.set(arg.path, null)
      return json({ metadata: {} })
    case 'files/delete_v2':
      for (const k of [...dropboxFiles.keys()])
        if (k === arg.path || k.startsWith(arg.path + '/')) dropboxFiles.delete(k)
      return json({ metadata: {} })
    case 'files/move_v2':
      moveTree(arg.from_path, arg.to_path)
      return json({ metadata: {} })
    case 'files/upload':
      assert.strictEqual(arg.mode, 'overwrite')
      dropboxFiles.set(arg.path, body)
      return json(meta(arg.path, body))
    case 'files/upload_session/start':
      dropboxSession = Buffer.alloc(0)
      return json({ session_id: 's1' })
    case 'files/upload_session/append_v2':
      assert.strictEqual(arg.cursor.offset, dropboxSession.length)
      dropboxSession = Buffer.concat([dropboxSession, body])
      return json(null)
    case 'files/upload_session/finish':
      assert.strictEqual(arg.cursor.offset, dropboxSession.length)
      dropboxFiles.set(arg.commit.path, Buffer.concat([dropboxSession, body]))
      return json(meta(arg.commit.path, body))
    case 'files/download': {
      const file = dropboxFiles.get(arg.path)
      return Buffer.isBuffer(file) ? sendRange(req, res, file) : conflict()
    }
  }
  json({ error_summary: 'unknown ' + name }, 400)
}

// ---- OneDrive ----
const oneDriveFiles = new Map<string, Buffer | null>()
function oneDrive(req: http.IncomingMessage, res: Res, u: URL, body: Buffer, json: Json) {
  const rest = decodeURIComponent(u.pathname.slice(6))
  if (rest === '/me/drive') return json({ id: 'drive' })
  const match = /^\/me\/drive\/root(?::(\/[^:]*))?(:?)(\/children|\/content|\/createUploadSession)?$/.exec(rest)
  assert(match, rest)
  const p = match[1] || '/'
  const op = match[3] || ''
  const value = oneDriveFiles.get(p)
  const info = (k: string, v: Buffer | null | undefined) => ({
    name: path.posix.basename(k),
    size: v?.length || 0,
    lastModifiedDateTime: '2026-10-28T10:00:00Z',
    ...(v === null ? { folder: {} } : { file: {} }),
  })
  const notFound = () => json({ error: { code: 'itemNotFound', message: 'not found' } }, 404)
  const host = `http://${req.headers.host}`
  if (op === '/children' && req.method === 'GET') {
    const all = [...oneDriveFiles].filter(([k]) => k !== '/' && path.posix.dirname(k) === p)
    const page = Number(u.searchParams.get('page') || 0)
    const next = all.length > (page + 1) * 2 ? { '@odata.nextLink': `${host}${u.pathname}?page=${page + 1}` } : {}
    return json({ value: all.slice(page * 2, page * 2 + 2).map(([k, v]) => info(k, v)), ...next })
  }
  if (op === '/children' && req.method === 'POST') {
    const b = JSON.parse(body.toString())
    assert.strictEqual(b['@microsoft.graph.conflictBehavior'], 'fail')
    oneDriveFiles.set(path.posix.join(p, b.name), null)
    return json({}, 201)
  }
  if (op === '/content' && req.method === 'GET') {
    if (!Buffer.isBuffer(value)) return notFound()
    res.statusCode = 302
    res.setHeader('location', `${host}/dl/${encodeURIComponent(p)}`)
    return res.end()
  }
  if (op === '/content' && req.method === 'PUT') {
    assert(body.length <= 4 * 1024 * 1024)
    oneDriveFiles.set(p, body)
    return json({}, 201)
  }
  if (op === '/createUploadSession') {
    oneDriveFiles.set(p, Buffer.alloc(0))
    return json({ uploadUrl: `${host}/odsession/${encodeURIComponent(p)}` })
  }
  if (req.method === 'GET')
    return value === undefined && p !== '/' ? notFound() : json(info(p, p === '/' ? null : value))
  if (req.method === 'DELETE') {
    for (const k of [...oneDriveFiles.keys()]) if (k === p || k.startsWith(p + '/')) oneDriveFiles.delete(k)
    res.statusCode = 204
    return res.end()
  }
  if (req.method === 'PATCH') {
    const b = JSON.parse(body.toString())
    const to = path.posix.join(b.parentReference.path.replace('/drive/root:', '') || '/', b.name)
    for (const k of [...oneDriveFiles.keys()])
      if (k === p || k.startsWith(p + '/')) {
        oneDriveFiles.set(to + k.slice(p.length), oneDriveFiles.get(k) ?? null)
        oneDriveFiles.delete(k)
      }
    return json({})
  }
  json({ error: 'unhandled' }, 500)
}

// ---- Google Drive ----
const googleFiles: GFile[] = []
let googleSession: GSession | null = null
const view = (f: GFile) => ({
  id: f.id,
  name: f.name,
  mimeType: f.mimeType,
  ...(f.data ? { size: String(f.data.length) } : {}),
  modifiedTime: '2026-10-28T10:00:00Z',
})
function addGoogleFile(meta: GSession['meta'], data?: Buffer): GFile {
  const file = {
    id: 'id' + (googleFiles.length + 100),
    name: meta.name ?? '',
    mimeType: meta.mimeType || 'application/octet-stream',
    parents: meta.parents || ['root'],
    data,
  }
  googleFiles.push(file)
  return file
}
function finishGoogleSession(s: GSession) {
  if (!s.existing) return view(addGoogleFile(s.meta, s.data))
  s.existing.data = s.data
  return view(s.existing)
}
function googleList(u: URL, json: Json) {
  const q = u.searchParams.get('q') ?? ''
  const parent = /'((?:[^'\\]|\\.)*)' in parents/.exec(q)?.[1] ?? ''
  const name = /name = '((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1')
  assert(q.includes('trashed = false'))
  const files = googleFiles.filter(
    f => !f.trashed && f.parents.includes(parent) && (name === undefined || f.name === name),
  )
  json({ files: files.map(view) })
}
function googleCreate(req: http.IncomingMessage, res: Res, u: URL, body: Buffer, json: Json) {
  const uploadType = u.searchParams.get('uploadType')
  if (uploadType === 'multipart') {
    const parts = body.toString('latin1').split(/--cd[0-9a-f]+/)
    const meta = JSON.parse(parts[1]?.split('\r\n\r\n')[1]?.trim() ?? '{}')
    const data = Buffer.from(parts[2]?.split('\r\n\r\n')[1]?.replace(/\r\n$/, '') ?? '', 'latin1')
    return json(view(addGoogleFile(meta, data)))
  }
  if (uploadType === 'resumable') {
    googleSession = { meta: JSON.parse(body.toString()), data: Buffer.alloc(0) }
    res.setHeader('location', `http://${req.headers.host}/gsession`)
    return res.end()
  }
  json(view(addGoogleFile(JSON.parse(body.toString()))))
}
function googleFile(req: http.IncomingMessage, res: Res, u: URL, n: string, body: Buffer, json: Json) {
  const id = /^\/files\/([^/?]+)/.exec(n)?.[1]
  const file = googleFiles.find(x => x.id === id)
  if (!file) return json({ error: { message: 'File not found' } }, 404)
  if (/\/export$/.test(n)) {
    assert(u.searchParams.get('mimeType')?.includes('wordprocessingml'))
    return res.end(Buffer.from('exported:' + file.name))
  }
  if (req.method === 'GET') return sendRange(req, res, file.data)
  const uploadType = u.searchParams.get('uploadType')
  if (uploadType === 'media') {
    file.data = body
    return json(view(file))
  }
  if (uploadType === 'resumable') {
    googleSession = { meta: JSON.parse(body.toString()), data: Buffer.alloc(0), existing: file }
    res.setHeader('location', `http://${req.headers.host}/gsession`)
    return res.end()
  }
  const patch = JSON.parse(body.toString())
  if (patch.trashed) file.trashed = true
  if (patch.name) file.name = patch.name
  const moveTo = u.searchParams.get('addParents')
  if (moveTo) file.parents = [moveTo]
  json(view(file))
}
function googleDrive(req: http.IncomingMessage, res: Res, u: URL, body: Buffer, json: Json) {
  const n = u.pathname.replace(/^\/g(d|up)/, '')
  if (n === '/about') return json({ user: {} })
  if (n === '/files' && req.method === 'GET') return googleList(u, json)
  if (n === '/files' && req.method === 'POST') return googleCreate(req, res, u, body, json)
  googleFile(req, res, u, n, body, json)
}

// ---- upload sessions and download links: pre-authenticated, no bearer token ----
function preauthenticated(req: http.IncomingMessage, res: Res, u: URL, body: Buffer, json: Json) {
  assert(!req.headers.authorization)
  if (u.pathname.startsWith('/dl/'))
    return sendRange(req, res, oneDriveFiles.get(decodeURIComponent(u.pathname.slice(4))) ?? undefined)
  const { from, to, total } = contentRange(req)
  if (u.pathname.startsWith('/odsession/')) {
    const key = decodeURIComponent(u.pathname.slice(10))
    const previous = oneDriveFiles.get(key) || Buffer.alloc(0)
    assert.strictEqual(previous.length, from)
    assert.strictEqual(body.length, to - from + 1)
    oneDriveFiles.set(key, Buffer.concat([previous, body]))
    return json({}, to + 1 === total ? 201 : 202)
  }
  const session = googleSession!
  assert.strictEqual(session.data.length, from)
  session.data = Buffer.concat([session.data, body])
  if (to + 1 < total) {
    res.statusCode = 308
    return res.end()
  }
  json(finishGoogleSession(session))
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? '/', 'http://x')
  const body = await bodyOf(req)
  const json: Json = (o, status = 200, headers = {}) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
    res.end(JSON.stringify(o))
  }
  if (u.pathname === '/token') return token(body, json)
  if (/^\/(dl|odsession|gsession)/.test(u.pathname)) return preauthenticated(req, res, u, body, json)
  if (!valid.has((req.headers.authorization || '').replace('Bearer ', '')))
    return json({ error_summary: 'expired_access_token/', error: { message: 'bad token' } }, 401)
  if (u.pathname.startsWith('/dbx/')) return dropbox(req, res, u.pathname.slice(7), body, json)
  if (u.pathname.startsWith('/graph/')) return oneDrive(req, res, u, body, json)
  if (/^\/g(d|up)\//.test(u.pathname)) return googleDrive(req, res, u, body, json)
  json({ error: 'unhandled ' + req.method + ' ' + req.url }, 500)
})

let base = ''
const provider = {
  authUrl: '',
  tokenUrl: '',
  scope: 'files.readwrite',
  params: { token_access_type: 'offline' },
}
/** the authorization URL last opened */
let seen: Record<string, string> = {}
/** the "browser": checks the authorization URL, then follows the redirect to the loopback */
async function browse(url: string) {
  seen = Object.fromEntries(new URL(url).searchParams)
  oauthState.challenge = seen.code_challenge ?? ''
  assert.strictEqual(seen.code_challenge_method, 'S256')
  assert.strictEqual(seen.client_id, 'app-id')
  assert.strictEqual(seen.response_type, 'code')
  assert(/^http:\/\/localhost:\d+\/callback$/.test(seen.redirect_uri ?? ''))
  const back = new URL(seen.redirect_uri ?? '')
  back.hostname = '127.0.0.1'
  back.searchParams.set('code', 'the-code')
  back.searchParams.set('state', seen.state ?? '')
  assert.strictEqual((await get(back.href)).status, 200)
}

beforeAll(async () => {
  base = `http://127.0.0.1:${await listen(server)}`
  provider.authUrl = base + '/authorize'
  provider.tokenUrl = base + '/token'
})
afterAll(() => stop(server))

describe('OAuth sign-in', () => {
  let first: Awaited<ReturnType<typeof authorize>>

  it('signs in with PKCE through the loopback, passing the provider parameters', async () => {
    resetTokens()
    first = await authorize(provider, { clientId: 'app-id' }, url => void browse(url))
    expect(seen.token_access_type).toBe('offline')
    expect(first).toMatchObject({ refreshToken: 'refresh-1', accessToken: 'access-1' })
  })

  it('requires a client ID', async () => {
    await expect(authorize(provider, { clientId: '' }, () => {})).rejects.toThrow(/client ID/)
  })

  it('refuses a redirect with a forged state', async () => {
    const forged = authorize(provider, { clientId: 'app-id' }, async url => {
      const back = new URL(new URL(url).searchParams.get('redirect_uri') ?? '')
      back.hostname = '127.0.0.1'
      back.searchParams.set('code', 'x')
      back.searchParams.set('state', 'forged')
      await get(back.href)
    })
    await expect(forged).rejects.toThrow(/sign-in failed|Authentication failure/)
  })

  it('exchanges the refresh token once the access token expires, and reports its rotation', async () => {
    const rotated: string[] = []
    const tokens = tokenSource(provider, { clientId: 'app-id' }, 'refresh-1', {
      first,
      onRefreshToken: t => rotated.push(t),
    })
    expect(await tokens.get()).toBe('access-2')
    expect(rotated).toEqual(['refresh-2'])
  })

  it('reports a refresh token the provider refuses', async () => {
    await expect(tokenSource(provider, { clientId: 'app-id' }, 'stale').get()).rejects.toThrow(/bad refresh token/)
  })
})

const DRIVES = [
  ['dropbox', () => ({ api: base + '/dbx', content: base + '/dbx' })],
  ['onedrive', () => ({ api: base + '/graph' })],
  ['gdrive', () => ({ api: base + '/gd', upload: base + '/gup' })],
] as const

describe.each(DRIVES)('%s', (type, endpoints) => {
  const saved: string[] = []
  const drive = { type, clientId: 'app-id' }
  const extra = () => ({
    oauth: { authUrl: provider.authUrl, tokenUrl: provider.tokenUrl },
    drive: { ...endpoints(), partSize: 8, singleMax: 12 },
    openUrl: (url: string) => browse(url),
    onRefreshToken: (t: string) => saved.push(t),
  })
  let s: Awaited<ReturnType<typeof open>>
  const names = async (dir: string) =>
    ((await call(s, 'readdir', dir)) as Array<{ filename: string }>).map(e => e.filename).sort()

  beforeAll(() => resetTokens())

  it('signs in through the browser the first time, then with the saved refresh token only', async () => {
    s = await open(drive, '', extra())
    expect(saved[0]).toBe('refresh-1')
    expect(await open(drive, saved.at(-1) ?? '', extra())).toBeTruthy()
  })

  it('creates folders, writes files and lists every page', async () => {
    await call(s, 'mkdir', '/docs')
    await call(s, 'mkdir', '/docs/sub')
    await call(s, 'writeFile', '/docs/a b.txt', 'hello world')
    await call(s, 'writeFile', '/docs/c.txt', 'third')
    expect(await names('/docs')).toEqual(['a b.txt', 'c.txt', 'sub'])
    expect((await call(s, 'stat', '/docs/a b.txt')).size).toBe(11)
    expect((await call(s, 'stat', '/docs/sub')).isDirectory()).toBe(true)
    await expect(call(s, 'stat', '/docs/missing')).rejects.toThrow(/No such file/)
    expect(await text(s.createReadStream('/docs/a b.txt'))).toBe('hello world')
  })

  it('uploads a large file in an upload session, overwrites and downloads it', async () => {
    // 79 bytes: several chunks of 8
    fs.writeFileSync(tmp, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(3) + '!')
    const content = fs.readFileSync(tmp, 'utf8')
    await call(s, 'fastPut', tmp, '/docs/big.bin')
    expect(await text(s.createReadStream('/docs/big.bin'))).toBe(content)
    await call(s, 'fastPut', tmp, '/docs/big.bin')
    await call(s, 'fastGet', '/docs/big.bin', tmp + '2')
    expect(fs.readFileSync(tmp + '2', 'utf8')).toBe(content)
  })

  it('moves and deletes a file', async () => {
    await call(s, 'rename', '/docs/c.txt', '/docs/sub/d.txt')
    expect(await names('/docs/sub')).toEqual(['d.txt'])
    await expect(call(s, 'stat', '/docs/c.txt')).rejects.toThrow(/No such file/)
    await call(s, 'unlink', '/docs/sub/d.txt')
    await expect(call(s, 'stat', '/docs/sub/d.txt')).rejects.toThrow(/No such file/)
  })

  it('refreshes an expired access token on its own', async () => {
    // sign-in tokens last 1 s in this mock, less the safety margin
    await new Promise(resolve => setTimeout(resolve, 50))
    expect((await names('/docs')).length).toBeGreaterThanOrEqual(2)
    expect(oauthState.refreshCount).toBeGreaterThanOrEqual(1)
  })

  it.runIf(type === 'gdrive')('exports Google documents to Office formats, and deletes to the trash', async () => {
    const docs = googleFiles.find(f => f.name === 'docs')
    googleFiles.push({
      id: 'native1',
      name: 'Plan',
      mimeType: 'application/vnd.google-apps.document',
      parents: [docs?.id ?? ''],
    })
    expect(await text(s.createReadStream('/docs/Plan'))).toBe('exported:Plan')
    expect(googleFiles.some(f => f.name === 'd.txt' && f.trashed)).toBe(true)
  })
})

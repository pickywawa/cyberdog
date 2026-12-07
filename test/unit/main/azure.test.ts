// Azure Blob storage against the official Azurite emulator: SharedKey, block upload, shared links (SAS) and
// Microsoft Entra ID bearer tokens.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { createRequire } from 'node:module'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { azure, open } from '../../../src/main/features/storage/object-storage'
import { bodyOf, call, listen, stop } from './storage-harness'

const KEY = 'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw=='
const ACCOUNT = 'devstoreaccount1'
const TENANT = '11111111-2222-3333-4444-555555555555'
const AZURITE = createRequire(import.meta.url)
  .resolve('azurite/package.json')
  .replace('package.json', 'dist/src/blob/main.js')
// Azurite takes several seconds to start on CI runners
const SLOW = 60000

const freePort = () =>
  new Promise<number>(resolve => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

async function waitPort(port: number): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const open = await new Promise<boolean>(resolve => {
      const socket = net.connect(port, '127.0.0.1')
      socket.on('connect', () => {
        socket.destroy()
        resolve(true)
      })
      socket.on('error', () => resolve(false))
    })
    if (open) return
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('Azurite did not start')
}

async function startAzurite(extra: string[] = []) {
  const port = await freePort()
  const args = [
    '--silent',
    '--blobHost',
    '127.0.0.1',
    '--blobPort',
    String(port),
    '--skipApiVersionCheck',
    '--inMemoryPersistence',
  ]
  const proc = spawn(process.execPath, [AZURITE, ...args, ...extra], { stdio: 'ignore' })
  await waitPort(port)
  return { port, stop: () => proc.kill() }
}

const fetchText = (url: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) =>
    (url.startsWith('https') ? https : http)
      .get(url, { rejectUnauthorized: false }, async res =>
        resolve({ status: res.statusCode ?? 0, body: String(await bodyOf(res)) }),
      )
      .on('error', reject),
  )

/** an unsigned JWT in the shape Azurite's "basic" OAuth validation expects */
function jwt(tenant: string): string {
  const now = Math.floor(Date.now() / 1000)
  const claims = {
    aud: 'https://storage.azure.com',
    iss: `https://sts.windows.net/${tenant}/`,
    iat: now - 60,
    nbf: now - 60,
    exp: now + 3600,
  }
  return (
    ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(claims)].map(x => Buffer.from(x).toString('base64url')).join('.') +
    '.c2ln'
  )
}

const names = async (s: unknown, dir: string) =>
  ((await call(s, 'readdir', dir)) as Array<{ filename: string }>).map(e => e.filename)

describe('Azure Blob with a shared key', () => {
  let az: Awaited<ReturnType<typeof startAzurite>>
  let srv: { type: string; url: string; user: string; bucket: string }
  let s: Awaited<ReturnType<typeof open>>
  const tmp = path.join(os.tmpdir(), 'cd-az-' + process.pid)
  const blobs = () => azure({ url: srv.url, container: 'cont', partSize: 10 }, { account: ACCOUNT, secret: KEY })

  beforeAll(async () => {
    az = await startAzurite()
    srv = { type: 'azure', url: `http://127.0.0.1:${az.port}/${ACCOUNT}`, user: ACCOUNT, bucket: '' }
    s = await open(srv, KEY)
  }, SLOW)
  afterAll(() => {
    az?.stop()
    fs.rmSync(tmp, { force: true })
  })

  it('refuses a wrong key', async () => {
    await expect(open(srv, 'AAAA')).rejects.toThrow(/Authentication failure/)
  })

  it('creates a container and folders, writes, reads and renames', async () => {
    await call(s, 'mkdir', '/cont')
    expect(await names(s, '/')).toContain('cont')
    await call(s, 'mkdir', '/cont/dir')
    await call(s, 'writeFile', '/cont/dir/a b.txt', 'hello')
    expect(await names(s, '/cont/dir')).toEqual(['a b.txt'])
    expect((await call(s, 'stat', '/cont/dir')).isDirectory()).toBe(true)
    expect((await call(s, 'stat', '/cont/dir/a b.txt')).size).toBe(5)
    await call(s, 'fastGet', '/cont/dir/a b.txt', tmp)
    expect(fs.readFileSync(tmp, 'utf8')).toBe('hello')
    await call(s, 'rename', '/cont/dir', '/cont/dir2')
    expect(await names(s, '/cont/dir2')).toEqual(['a b.txt'])
  })

  it('uploads in blocks and reads a range (resume)', async () => {
    fs.writeFileSync(tmp, 'x'.repeat(35))
    await blobs().putFile('/big.bin', tmp)
    expect((await blobs().stat('/big.bin')).size).toBe(35)
    const tail: Buffer[] = []
    for await (const chunk of await blobs().get('/big.bin', 30)) tail.push(chunk as Buffer)
    expect(Buffer.concat(tail).toString()).toBe('xxxxx')
  })

  it('signs shared links (SAS) the emulator accepts, and a forged one is refused', async () => {
    const link = await blobs().link!('/dir2/a b.txt', 600)
    const got = await fetchText(link)
    expect(got).toEqual({ status: 200, body: 'hello' })
    expect((await fetchText(link.replace(/sig=[^&]+/, 'sig=AAAA'))).status).toBe(403)
  })

  it('deletes the files, the folder and the container', async () => {
    await call(s, 'unlink', '/cont/big.bin')
    await call(s, 'unlink', '/cont/dir2/a b.txt')
    await call(s, 'rmdir', '/cont/dir2')
    await call(s, 'rmdir', '/cont')
    expect(await names(s, '/')).not.toContain('cont')
  })
})

describe('Azure Blob with Microsoft Entra ID', () => {
  let secure: Awaited<ReturnType<typeof startAzurite>>
  let login = ''
  let previousTls: string | undefined
  // a fake authority answering the client-credentials grant
  const authority = http.createServer(async (req, res) => {
    const form = new URLSearchParams(String(await bodyOf(req)))
    const valid =
      form.get('grant_type') === 'client_credentials' && form.get('scope') === 'https://storage.azure.com/.default'
    if (form.get('client_secret') !== 'right' || !valid) {
      res.statusCode = 401
      return res.end(JSON.stringify({ error: 'invalid_client', error_description: 'Invalid client secret' }))
    }
    res.end(JSON.stringify({ access_token: jwt(TENANT), expires_in: 3600 }))
  })
  const entra = () => ({
    type: 'azure',
    azureAuth: 'entra',
    url: `https://127.0.0.1:${secure.port}/${ACCOUNT}`,
    user: ACCOUNT,
    tenant: TENANT,
    clientId: '99999999-8888-7777-6666-555555555555',
  })

  beforeAll(async () => {
    login = `http://127.0.0.1:${await listen(authority)}`
    const fixtures = path.join(__dirname, '../../fixtures')
    secure = await startAzurite([
      '--oauth',
      'basic',
      '--cert',
      path.join(fixtures, 'test-cert.pem'),
      '--key',
      path.join(fixtures, 'test-key.pem'),
    ])
    // the emulator's certificate is self-signed
    previousTls = process.env.NODE_TLS_REJECT_UNAUTHORIZED
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  }, SLOW)
  afterAll(() => {
    if (previousTls === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previousTls
    secure?.stop()
    stop(authority)
  })

  it('refuses a wrong client secret with the authority message', async () => {
    await expect(open(entra(), 'wrong', { azure: { login } })).rejects.toThrow(/Invalid client secret/)
  })

  it('works with the bearer token, without shared links', async () => {
    const s = await open(entra(), 'right', { azure: { login } })
    await call(s, 'mkdir', '/ent')
    await call(s, 'writeFile', '/ent/x.txt', 'entra')
    expect(await names(s, '/ent')).toEqual(['x.txt'])
    await expect(
      (s as unknown as { link(p: string, ttl: number): Promise<string> }).link('/ent/x.txt', 60),
    ).rejects.toThrow(/not available/)
  })
})

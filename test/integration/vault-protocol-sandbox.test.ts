// The vault protocols on a local TLS sandbox, not the vendors' servers: real TLS with a test CA (validation stays
// on) and vendor-shaped answers; the command-line vaults run as separate Node processes.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import https from 'node:https'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createVaults } from '../../src/main/features/workspace/vaults/secret-vaults'

const GUID = '11111111-1111-4111-8111-111111111111'
const ENTRY = '22222222-2222-4222-8222-222222222222'
const UID = 'abcdefghijklmnopqrstuvwxyz'
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-protocol-sandbox-'))
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(s).map(x => x ^ 77),
  decryptString: (b: Buffer) => Buffer.from(b).map(x => x ^ 77).toString(),
}
const state = { password: 'sandbox-password', denied: false, logins: 0, logouts: 0 }

type Reply = (data: unknown, status?: number) => void
type Request = IncomingMessage & { url: string }

function azure(req: Request, path: string, reply: Reply) {
  if (req.headers.authorization !== 'Bearer sandbox-token') return reply({}, 401)
  const secret = { host: 'server.test', user: 'deploy', password: state.password }
  reply(path === '/secrets' ? { value: [{ id: 'https://company.vault.azure.net/secrets/server' }] } : { value: JSON.stringify(secret) })
}

function teampass(req: Request, reply: Reply) {
  if (req.headers.authorization !== 'Bearer sandbox-token') return reply({}, 401)
  reply([{ id: 1, id_tree: 1, label: 'Server', login: 'deploy', url: 'ssh://server.test', pwd: state.password, inactif: 0 }])
}

function manageengine(req: Request, path: string, reply: Reply) {
  if (req.headers.authtoken !== 'sandbox-token') return reply({}, 401)
  const details = path.endsWith('/resources')
    ? [{ 'RESOURCE ID': '1', 'RESOURCE NAME': 'Server' }]
    : path.endsWith('/password')
      ? { PASSWORD: state.password }
      : { 'DNS NAME': 'server.test', 'ACCOUNT LIST': [{ 'ACCOUNT ID': '2', 'ACCOUNT NAME': 'deploy' }] }
  reply({ operation: { result: { status: 'Success' }, Details: details } })
}

async function devolutions(req: Request, path: string, reply: Reply) {
  if (path.endsWith('/login')) {
    let body = ''
    for await (const chunk of req) body += chunk
    if (JSON.parse(body).appSecret !== 'sandbox-token' || req.method !== 'POST') return reply({}, 401)
    state.logins++
    return reply({ tokenId: 'sandbox-session' })
  }
  if (req.headers.tokenid !== 'sandbox-session') return reply({}, 401)
  if (path.endsWith('/logout')) {
    state.logouts++
    return reply({ ok: true })
  }
  const entry = { id: ENTRY, host: 'server.test', username: 'deploy', password: state.password }
  reply(path.endsWith('/entry') ? { data: [{ id: ENTRY, name: 'Server' }] } : entry)
}

function hashicorp(req: Request, path: string, reply: Reply) {
  if (req.headers['x-vault-token'] !== 'sandbox-token') return reply({}, 401)
  const secret = { host: 'server.test', user: 'deploy', password: state.password }
  reply(path.includes('/metadata/') ? { data: { keys: ['server'] } } : { data: { data: secret } })
}

function route(req: Request, reply: Reply): unknown {
  const path = new URL(req.url, 'https://localhost').pathname
  if (state.denied) return reply({ error: 'do not leak private details' }, 403)
  if (req.headers.host?.startsWith('company.vault.azure.net')) return azure(req, path, reply)
  if (path.startsWith('/tp/')) return teampass(req, reply)
  if (path.startsWith('/pmp/')) return manageengine(req, path, reply)
  if (path.startsWith('/dvls/')) return devolutions(req, path, reply)
  if (path.startsWith('/v1/')) return hashicorp(req, path, reply)
  reply({}, 404)
}

// what the command-line vaults print, by program (separate Node processes)
const CLI_FIXTURE = `const p=process.argv[2],args=process.argv.slice(3),password=process.env.SANDBOX_PASSWORD,entry=${JSON.stringify(ENTRY)},uid=${JSON.stringify(UID)};
let result;
if(p==='op')result=args.includes('list')?[{id:uid,title:'Server'}]:{id:uid,fields:[{id:'host',value:'server.test'},{id:'username',value:'deploy'},{id:'password',value:password}]};
if(p==='bw')result=args.includes('list')?[{id:entry,name:'Server'}]:args.includes('sync')?{}:{id:entry,login:{username:'deploy',password,uris:[{uri:'ssh://server.test'}]}};
if(p==='aws')result=args.includes('list-secrets')?{SecretList:[{Name:'server'}]}:{SecretString:JSON.stringify({host:'server.test',user:'deploy',password})};
if(p==='ksm')result=args.includes('list')?[{uid,title:'Server'}]:[{uid,fields:[{type:'host',value:[{hostName:'server.test'}]},{type:'login',value:['deploy']},{type:'password',value:[password]}]}];
process.stdout.write(JSON.stringify(result));`

describe.skipIf(process.platform === 'win32')('vault protocols on a local TLS sandbox', () => {
  let service: https.Server
  let origin = ''
  let cert: Buffer
  let port = 0

  /** fetch over TLS to the sandbox only, trusting its test CA unless told not to */
  const fetchTLS = (url: string, options: RequestInit = {}, trust = true): Promise<Response> =>
    new Promise((resolve, reject) => {
      const target = new URL(url)
      if (target.origin !== origin && target.origin !== 'https://company.vault.azure.net')
        return reject(new Error('Sandbox blocks external network'))
      const req = https.request(
        url,
        {
          port,
          servername: target.hostname,
          method: options.method || 'GET',
          headers: options.headers as Record<string, string>,
          signal: options.signal ?? undefined,
          ca: trust ? cert : undefined,
          rejectUnauthorized: true,
          lookup: ((_host: string, opts: { all?: boolean }, cb: (...args: unknown[]) => void) =>
            opts.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) as never,
        },
        response =>
          resolve(
            new Response(Readable.toWeb(response) as ReadableStream, {
              status: response.statusCode,
              headers: response.headers as Record<string, string>,
            }),
          ),
      )
      req.on('error', reject)
      if (options.body) req.write(options.body)
      req.end()
    })

  beforeAll(async () => {
    const key = path.join(directory, 'key.pem')
    const certFile = path.join(directory, 'cert.pem')
    const san = 'subjectAltName=DNS:localhost,DNS:company.vault.azure.net,IP:127.0.0.1'
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', certFile, '-subj', '/CN=localhost'].concat(
        ['-addext', san, '-days', '1'],
      ),
      { stdio: 'ignore' },
    )
    cert = fs.readFileSync(certFile)
    service = https.createServer({ key: fs.readFileSync(key), cert }, (req, res) => {
      const reply: Reply = (data, status = 200) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(data))
      }
      void route(req as Request, reply)
    })
    await new Promise<void>(resolve => service.listen(0, '127.0.0.1', resolve))
    port = (service.address() as AddressInfo).port
    origin = 'https://localhost:' + port
  })

  afterAll(async () => {
    await new Promise(resolve => service?.close(resolve))
    fs.rmSync(directory, { recursive: true, force: true })
  })

  const HTTPS = () => [
    { provider: 'teampass', url: origin + '/tp', folderIds: '1', item: '1' },
    { provider: 'manageengine', url: origin + '/pmp', item: '1:2' },
    { provider: 'devolutions', url: origin + '/dvls', applicationKey: GUID, remoteVaultId: GUID, item: ENTRY },
    { provider: 'hashicorp', url: origin, mount: 'kv', prefix: 'servers', item: 'servers/server' },
    { provider: 'azure', azureVault: 'company', item: 'server' },
  ]

  it.each(['teampass', 'manageengine', 'devolutions', 'hashicorp', 'azure'])(
    '%s: browses, previews without the secret, resolves the current password, then denies and locks',
    async provider => {
      const config = HTTPS().find(c => c.provider === provider)!
      const store = createVaults({ directory: path.join(directory, provider), safeStorage, fetch: fetchTLS, authorize: async () => {} } as never)
      state.password = 'sandbox-password'
      const connector = await store.saveConnector({ ...config, name: provider, token: 'sandbox-token' })
      expect((await store.browse(connector.id))[0].id).toBe(config.item)
      expect(JSON.stringify(await store.preview(connector.id, config.item))).not.toContain(state.password)
      const pin = await store.pin({ vaultId: connector.id, itemId: config.item, name: 'Server', host: 'server.test', user: 'deploy', port: 22 })
      expect((await store.resolve(pin)).vaultPassword).toBe('sandbox-password')
      // a rotated password is read again, never cached
      state.password = 'sandbox-rotated'
      expect((await store.resolve(pin)).vaultPassword).toBe('sandbox-rotated')
      state.denied = true
      await expect(store.resolve(pin)).rejects.toThrow('vault.denied')
      state.denied = false
      store.lock(connector.id)
      await expect(store.resolve(pin)).rejects.toThrow('vault.locked')
      // every Devolutions session opened is closed
      expect(state.logins).toBe(state.logouts)
    },
  )

  it('refuses a server whose certificate is not trusted', async () => {
    const untrusted = createVaults({
      directory: path.join(directory, 'untrusted'),
      safeStorage,
      fetch: (url: string, options: RequestInit) => fetchTLS(url, options, false),
      authorize: async () => {},
    } as never)
    const connector = await untrusted.saveConnector({ provider: 'teampass', name: 'Untrusted', url: origin + '/tp', folderIds: '1', token: 'sandbox-token' })
    await expect(untrusted.browse(connector.id)).rejects.toThrow('vault.network')
  })

  it.each([
    ['onepassword', 'op', UID],
    ['bitwarden', 'bw', ENTRY],
    ['aws', 'aws', 'server'],
    ['keeper', 'ksm', UID],
  ])('%s: reads the entries and the password through its command-line tool', async (provider, binary, item) => {
    const fixture = path.join(directory, 'cli-fixture.cjs')
    fs.writeFileSync(fixture, CLI_FIXTURE)
    const run = (file: string, args: string[], env: NodeJS.ProcessEnv) =>
      new Promise<string>((resolve, reject) => {
        const name = path.basename(file).replace(/\.exe$/, '')
        const child = execFile(
          process.execPath,
          [fixture, name, ...args],
          { env: { ...env, SANDBOX_PASSWORD: state.password }, timeout: 10000, maxBuffer: 1024 * 1024, shell: false },
          (error, out) => (error ? reject(error) : resolve(out)),
        )
        child.stdin?.end()
      })
    const cli = createVaults({ directory: path.join(directory, 'cli-' + provider), safeStorage, fetch: fetchTLS, authorize: async () => {}, run } as never)
    const connector = await cli.saveConnector({
      provider,
      name: provider,
      cliPath: path.join(directory, binary),
      region: 'eu-west-1',
      token: provider === 'bitwarden' ? 'sandbox-session' : '',
    })
    expect((await cli.browse(connector.id))[0].id).toBe(item)
    const pin = await cli.pin({ vaultId: connector.id, itemId: item, name: 'Server', host: 'server.test', user: 'deploy', port: 22 })
    expect((await cli.resolve(pin)).vaultPassword).toBe(state.password)
  })
}, 120000)

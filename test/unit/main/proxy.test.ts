// Storage proxies: HTTP CONNECT and SOCKS5, with and without a login, for WebDAV (http and https) and FTP (control
// and passive data connections).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import bunyan from 'bunyan'
import FtpSrv from 'ftp-srv'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { open } from '../../../src/main/features/storage/object-storage'
import { call, listen, stop } from './storage-harness'

const FIXTURES = path.join(__dirname, '../../fixtures')
const MULTISTATUS =
  '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>'

interface Proxy {
  server: net.Server
  /** the targets of the tunnels opened */
  targets: string[]
}

/** pipes a client to its target once the proxy said yes */
function tunnel(proxy: Proxy, client: net.Socket, host: string, port: number, ready: (up: net.Socket) => void) {
  const up = net.connect(port, host, () => {
    proxy.targets.push(`${host}:${port}`)
    ready(up)
    up.pipe(client)
    client.pipe(up)
  })
  up.on('error', () => client.destroy())
  client.on('error', () => up.destroy())
}

function connectProxy(login: string | null): Proxy {
  const server = http.createServer()
  const proxy: Proxy = { server, targets: [] }
  server.on('connect', (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
    if (login && req.headers['proxy-authorization'] !== 'Basic ' + Buffer.from(login).toString('base64'))
      return client.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n')
    const [host = '', port = ''] = (req.url ?? '').split(':')
    tunnel(proxy, client, host, Number(port), up => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      up.write(head)
    })
  })
  return proxy
}

/** reads the SOCKS5 greeting, the login (RFC 1929) and the CONNECT request as they arrive */
function socksSession(proxy: Proxy, login: string | null, client: net.Socket) {
  let stage: 'greeting' | 'login' | 'request' = 'greeting'
  let buf = Buffer.alloc(0)
  const at = (i: number) => buf[i] ?? 0
  const step = (): boolean => {
    if (stage === 'greeting' && buf.length >= 2 + at(1)) {
      const method = login ? 2 : 0
      if (!buf.subarray(2, 2 + at(1)).includes(method)) return !client.end()
      client.write(Buffer.from([5, method]))
      buf = buf.subarray(2 + at(1))
      stage = login ? 'login' : 'request'
      return true
    }
    if (stage === 'login' && buf.length >= 2 && buf.length >= 3 + at(1) + at(2 + at(1))) {
      const user = buf.subarray(2, 2 + at(1)).toString()
      const pass = buf.subarray(3 + at(1), 3 + at(1) + at(2 + at(1))).toString()
      const good = `${user}:${pass}` === login
      client.write(Buffer.from([1, good ? 0 : 1]))
      if (!good) return !client.end()
      buf = buf.subarray(3 + at(1) + at(2 + at(1)))
      stage = 'request'
      return true
    }
    if (stage !== 'request' || buf.length < 5) return false
    const domain = at(3) === 3
    const length = domain ? at(4) : 4
    const headLength = domain ? 5 + length : 4 + length
    if (buf.length < headLength + 2) return false
    const host = domain ? buf.subarray(5, 5 + length).toString() : [...buf.subarray(4, 8)].join('.')
    client.removeListener('data', onData)
    tunnel(proxy, client, host, buf.readUInt16BE(headLength), () =>
      client.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])),
    )
    return false
  }
  function onData(chunk: Buffer) {
    buf = Buffer.concat([buf, chunk])
    while (step());
  }
  client.on('error', () => {})
  client.on('data', onData)
}

function socksProxy(login: string | null): Proxy {
  const proxy: Proxy = { server: net.createServer(client => socksSession(proxy, login, client)), targets: [] }
  return proxy
}

const freePort = () =>
  new Promise<number>(resolve => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

async function ftpServer(root: string) {
  const port = await freePort()
  const pasv = await freePort()
  const server = new FtpSrv({
    url: `ftp://127.0.0.1:${port}`,
    pasv_url: '127.0.0.1',
    pasv_min: pasv,
    pasv_max: pasv + 20,
    anonymous: false,
    log: bunyan.createLogger({ name: 'ftp', level: bunyan.FATAL + 1 }),
  })
  server.on('login', ({ username, password }, resolve, reject) =>
    username === 'me' && password === 'pw' ? resolve({ root }) : reject(new Error('bad')),
  )
  await server.listen()
  return { port, stop: () => server.close() }
}

// the WebDAV target, over plain http and over https (an untrusted certificate, accepted explicitly)
function webdav(req: http.IncomingMessage, res: http.ServerResponse) {
  if (req.headers.authorization !== 'Basic ' + Buffer.from('me:pw').toString('base64')) {
    res.statusCode = 401
    return res.end()
  }
  res.statusCode = 207
  res.end(MULTISTATUS)
}
const plain = http.createServer(webdav)
const secure = https.createServer(
  {
    key: fs.readFileSync(path.join(FIXTURES, 'test-key.pem')),
    cert: fs.readFileSync(path.join(FIXTURES, 'test-cert.pem')),
  },
  webdav,
)
let plainPort = 0
let securePort = 0
beforeAll(async () => {
  plainPort = await listen(plain)
  securePort = await listen(secure)
})
afterAll(() => stop(plain, secure))

describe.each([
  ['http', connectProxy, null],
  ['http with a login', connectProxy, 'pu:pp'],
  ['socks5', socksProxy, null],
  ['socks5 with a login', socksProxy, 'pu:pp'],
] as const)('%s proxy', (kind, make, login) => {
  const [user = '', pass = ''] = (login ?? ':').split(':')
  const via = (proxyPort: number) => ({
    proxyType: kind.startsWith('http') ? 'http' : 'socks5',
    proxyHost: '127.0.0.1',
    proxyPort,
    proxyUser: user,
  })
  let proxy: Proxy
  let proxyPort = 0
  const dav = (url: string, extra: object = {}, proxyPass = pass) =>
    open({ type: 'webdav', url, user: 'me', ...via(proxyPort), ...extra }, 'pw', { proxyPass })

  beforeAll(async () => {
    proxy = make(login)
    proxyPort = await listen(proxy.server as http.Server)
  })
  afterAll(() => proxy.server.close())

  it('tunnels WebDAV over http and https', async () => {
    await dav(`http://127.0.0.1:${plainPort}`)
    await dav(`https://127.0.0.1:${securePort}`, { insecureTls: true })
    expect([...new Set(proxy.targets)]).toEqual([`127.0.0.1:${plainPort}`, `127.0.0.1:${securePort}`])
  })

  it('still refuses an untrusted certificate unless accepted', async () => {
    await expect(dav(`https://127.0.0.1:${securePort}`)).rejects.toThrow(/self.signed|certificate/i)
  })

  it.skipIf(!login)('refuses a wrong proxy password', async () => {
    await expect(dav(`http://127.0.0.1:${plainPort}`, {}, 'wrong')).rejects.toThrow(/Proxy authentication required/)
  })

  it('tunnels both the FTP control connection and its data connections', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-ftp-proxy-'))
    const ftp = await ftpServer(root)
    const ftpProxy = make(login)
    const port = await listen(ftpProxy.server as http.Server)
    try {
      const s = await open(
        { type: 'ftp', host: '127.0.0.1', port: ftp.port, security: 'none', user: 'me', ...via(port) },
        'pw',
        { proxyPass: pass },
      )
      await call(s, 'mkdir', '/d')
      await call(s, 'writeFile', '/d/a.txt', 'hello')
      expect(((await call(s, 'readdir', '/d')) as Array<{ filename: string }>).map(e => e.filename)).toEqual(['a.txt'])
      const chunks: Buffer[] = []
      for await (const chunk of s.createReadStream('/d/a.txt')) chunks.push(chunk as Buffer)
      expect(Buffer.concat(chunks).toString()).toBe('hello')
      // one control connection and at least two data connections
      expect(ftpProxy.targets.length).toBeGreaterThanOrEqual(3)
      s.end()
    } finally {
      ftp.stop()
      ftpProxy.server.close()
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

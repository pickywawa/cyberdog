// The outbound proxy (HTTP CONNECT or SOCKS5) of the file protocols, and the TLS options of the HTTP-based ones.
// ProxySocket is a net.Socket that reaches its target through the proxy: callers use it like any socket
// (`connect({ host, port })`), so basic-ftp and Node's http(s) agents need no proxy support of their own.
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'

export interface Proxy {
  type: 'http' | 'socks5' | string
  host: string
  port: number
  user?: string
  pass?: string
}

const SOCKS_ERRORS: Record<number, string> = {
  1: 'general failure',
  2: 'connection not allowed',
  3: 'network unreachable',
  4: 'host unreachable',
  5: 'connection refused',
  6: 'TTL expired',
  7: 'command not supported',
  8: 'address type not supported',
}

/** what the proxy sends before the tunnel is up, read by the handshake */
class Handshake {
  private buf = Buffer.alloc(0)
  private wake: (() => void) | null = null
  closed = false

  push(chunk: Buffer): void {
    this.buf = Buffer.concat([this.buf, chunk])
    this.wake?.()
  }

  close(): void {
    this.closed = true
    this.wake?.()
  }

  private wait(): Promise<void> {
    if (this.closed) throw new Error('Proxy connection closed')
    return new Promise(resolve => (this.wake = resolve))
  }

  /** the next n bytes */
  async take(n: number): Promise<Buffer> {
    while (this.buf.length < n) await this.wait()
    const bytes = this.buf.subarray(0, n)
    this.buf = this.buf.subarray(n)
    return bytes
  }

  /** the bytes up to and including the marker */
  async until(marker: string): Promise<Buffer> {
    for (let i = this.buf.indexOf(marker); ; i = this.buf.indexOf(marker)) {
      if (i >= 0) return this.take(i + marker.length)
      await this.wait()
    }
  }

  /** what came after the handshake (the first bytes of the target) */
  rest(): Buffer {
    const rest = this.buf
    this.buf = Buffer.alloc(0)
    return rest
  }
}

/** the socket being tunnelled, and where to */
interface Tunnel {
  socket: net.Socket
  hs: Handshake
  proxy: Proxy
  host: string
  port: number
}

async function httpConnect({ socket, hs, proxy, host, port }: Tunnel): Promise<void> {
  const { user, pass } = proxy
  const auth = user ? `Proxy-Authorization: Basic ${Buffer.from(`${user}:${pass || ''}`).toString('base64')}\r\n` : ''
  const target = host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${auth}\r\n`)
  const head = (await hs.until('\r\n\r\n')).toString('latin1')
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1])
  if (status === 407) throw new Error('Proxy authentication required')
  if (status !== 200) throw new Error('Proxy refused the connection' + (status ? ` (HTTP ${status})` : ''))
}

async function socksAuth(socket: net.Socket, hs: Handshake, { user, pass }: Proxy): Promise<void> {
  socket.write(Buffer.from(user ? [5, 2, 0, 2] : [5, 1, 0]))
  const choice = await hs.take(2)
  if (choice[0] !== 5 || choice[1] === 0xff) throw new Error('SOCKS5 proxy rejected the authentication methods')
  if (choice[1] !== 2) return
  const u = Buffer.from(user || '')
  const p = Buffer.from(pass || '')
  socket.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p]))
  if ((await hs.take(2))[1] !== 0) throw new Error('Proxy authentication required')
}

/** the length of the bound address the proxy answers with (IPv4, IPv6 or a name), port included */
async function boundLength(hs: Handshake, type: number | undefined): Promise<number> {
  if (type === 1) return 6
  if (type === 4) return 18
  return ((await hs.take(1))[0] ?? 0) + 2
}

async function socks5({ socket, hs, proxy, host, port }: Tunnel): Promise<void> {
  await socksAuth(socket, hs, proxy)
  const ip = net.isIPv4(host)
  const addr = ip
    ? Buffer.from(host.split('.').map(Number))
    : Buffer.concat([Buffer.from([Buffer.byteLength(host)]), Buffer.from(host)])
  socket.write(Buffer.concat([Buffer.from([5, 1, 0, ip ? 1 : 3]), addr, Buffer.from([port >> 8, port & 0xff])]))
  const reply = await hs.take(4)
  const code = reply[1] ?? 0
  if (code !== 0) throw new Error('SOCKS5 proxy: ' + (SOCKS_ERRORS[code] || 'error ' + code))
  await hs.take(await boundLength(hs, reply[3]))
}

type Emitted = Parameters<net.Socket['emit']>

export class ProxySocket extends net.Socket {
  tunneled = false
  private target = { host: '', port: 0 }
  private readonly hs = new Handshake()
  private pendingEncoding?: BufferEncoding

  constructor(readonly proxy: Proxy) {
    super()
  }

  /** Until the tunnel is up, the proxy's own bytes and the TCP "connect" are kept away from the caller. */
  override emit(...[event, ...args]: Emitted): boolean {
    if (this.tunneled) return super.emit(event, ...args)
    if (event === 'connect') {
      this.tunnel().then(
        () => {
          this.emit('connect')
          this.emit('ready')
        },
        (error: Error) => this.destroy(error),
      )
      return true
    }
    if (event === 'ready') return true
    if (event === 'data') {
      this.hs.push(args[0] as Buffer)
      return true
    }
    if (event === 'close') this.hs.close()
    return super.emit(event, ...args)
  }

  /** basic-ftp asks for text mode up front; the proxy handshake is binary, so it is applied once tunnelled */
  override setEncoding(encoding?: BufferEncoding): this {
    if (this.tunneled) return super.setEncoding(encoding)
    this.pendingEncoding = encoding
    return this
  }

  override connect(...args: unknown[]): this {
    const [options, callback] = args as [{ host: string; port: number }, (() => void)?]
    this.target = { host: options.host, port: options.port }
    // callers compare it with the addresses the server announces
    Object.defineProperty(this, 'remoteAddress', { get: () => this.target.host, configurable: true })
    if (callback) this.once('connect', callback)
    return super.connect({ host: this.proxy.host, port: this.proxy.port })
  }

  private async tunnel(): Promise<void> {
    this.resume()
    // net starts reading only from its own 'connect' listener, which this class held back
    ;(this as unknown as { _read(n: number): void })._read(0)
    const handshake = this.proxy.type === 'socks5' ? socks5 : httpConnect
    await handshake({ socket: this, hs: this.hs, proxy: this.proxy, ...this.target })
    this.tunneled = true
    if (this.pendingEncoding) super.setEncoding(this.pendingEncoding)
    const rest = this.hs.rest()
    if (rest.length) this.unshift(rest)
  }
}

type ConnectionCallback = (error: Error | null, socket?: net.Socket) => void

/** an agent's connections through the proxy; the request starts once the tunnel is up (callback form of
 * createConnection), so nothing is written to the proxy before then */
function tunnelled(agent: http.Agent, proxy: Proxy, secure: boolean): void {
  const create = (options: https.RequestOptions & tls.ConnectionOptions, callback: ConnectionCallback) => {
    const raw = new ProxySocket(proxy)
    raw.once('error', callback)
    const host = String(options.host || options.hostname)
    raw.connect({ host, port: Number(options.port) || (secure ? 443 : 80) }, () => {
      raw.removeListener('error', callback)
      const name = options.servername || host
      callback(
        null,
        secure ? tls.connect({ ...options, socket: raw, servername: net.isIP(name) ? undefined : name }) : raw,
      )
    })
    return undefined
  }
  ;(agent as unknown as { createConnection: typeof create }).createConnection = create
}

/** the agent of http(s).request: through the proxy and/or accepting untrusted certificates; undefined when neither */
export function agentFor(
  { proxy, insecure }: { proxy?: Proxy; insecure?: boolean } = {},
  protocol?: string,
): http.Agent | undefined {
  if (!proxy && !insecure) return undefined
  const secure = protocol === 'https:'
  const agent = secure ? new https.Agent(insecure ? { rejectUnauthorized: false } : {}) : new http.Agent()
  if (proxy) tunnelled(agent, proxy, secure)
  return agent
}

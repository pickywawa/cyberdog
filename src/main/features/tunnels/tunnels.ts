// SSH port forwarding: local (-L), remote (-R) and dynamic SOCKS5 (-D) tunnels.
// Each server gets one dedicated SSH connection, shared by all of its running tunnels and closed with the last one.
import type { TunnelDef, TunnelStatus, TunnelType } from '@shared/workspace/types'
import crypto from 'node:crypto'
import net, { type AddressInfo, type Server, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { socks5 } from './socks5'

export { socks5 } from './socks5'

export const TYPES: TunnelType[] = ['local', 'remote', 'dynamic']
const HOST = /^[A-Za-z0-9._:\-[\]%]{1,255}$/
const LOOPBACK = ['127.0.0.1', 'localhost', '::1']
const LISTEN_ERRORS: Record<string, string> = { EADDRINUSE: 'tunnel.port_in_use', EACCES: 'tunnel.port_denied' }

const fail = (code: string): never => {
  throw new Error(code)
}
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))
/** closing a stream that may already be gone */
const quietly = (close: () => unknown): void => {
  try {
    close()
  } catch {
    // already closed
  }
}

function port(v: unknown, allowZero = false): number {
  const n = Number(v)
  if (!Number.isInteger(n) || n < (allowZero ? 0 : 1) || n > 65535) fail('tunnel.invalid_port')
  return n
}

function host(v: unknown): string {
  const s = String(v ?? '').trim()
  if (!HOST.test(s)) fail('tunnel.invalid_host')
  return s.replace(/^\[|\]$/g, '')
}

const validId = (id: unknown): id is string => typeof id === 'string' && !!id && id.length <= 128
const isType = (type: unknown): type is TunnelType => TYPES.includes(type as TunnelType)

function bindHostOf(value: unknown, type: TunnelType): string {
  if (value !== undefined && value !== '') return host(value)
  return type === 'remote' ? 'localhost' : '127.0.0.1'
}

/** A saved tunnel definition, checked and reduced to its known fields. */
export function normalize(raw: unknown): TunnelDef {
  if (!raw || typeof raw !== 'object') fail('tunnel.invalid')
  const d = raw as Record<string, unknown>
  const type = isType(d.type) ? d.type : fail('tunnel.invalid_type')
  const serverId = validId(d.serverId) ? d.serverId : fail('tunnel.invalid')
  const def: TunnelDef = {
    id: validId(d.id) ? d.id : crypto.randomUUID(),
    serverId,
    type,
    name: String(d.name || '')
      .trim()
      .slice(0, 120),
    bindHost: bindHostOf(d.bindHost, type),
    bindPort: port(d.bindPort, type === 'remote'),
    auto: d.auto === true,
  }
  if (type !== 'dynamic') {
    def.destHost = host(d.destHost)
    def.destPort = port(d.destPort)
  }
  return def
}

/** How a tunnel reads in a list: "127.0.0.1:5433 → db.internal:5432" */
export function describe(d: TunnelDef): string {
  const bind = `${d.bindHost}:${d.bindPort}`
  if (d.type === 'dynamic') return `SOCKS5 ${bind}`
  const arrow = d.type === 'local' ? '→' : '⇠'
  return `${bind} ${arrow} ${d.destHost}:${d.destPort}`
}

/** reachable from other computers */
export const exposed = (d: TunnelDef): boolean => !LOOPBACK.includes(d.bindHost)

/** an SSH channel (or the socket it is bridged with) */
export type Channel = Duplex & { close?(): void }
export interface TcpInfo {
  destPort: number
}

/** what the tunnels need of an ssh2 Client */
export interface TunnelClient {
  on(event: 'tcp connection', listener: (info: TcpInfo, accept: () => Channel, reject: () => void) => void): unknown
  on(event: 'close', listener: () => void): unknown

  forwardOut(srcIP: string, srcPort: number, dstIP: string, dstPort: number, cb: Callback<Channel>): unknown
  forwardIn(host: string, port: number, cb: Callback<number>): unknown
  unforwardIn(host: string, port: number, cb: () => void): unknown
  end(): unknown
}
type Callback<T> = (error: Error | undefined, value: T) => void

export interface TunnelDeps {
  connect(serverId: string): Promise<TunnelClient>
  /** informs the window */
  send?(channel: 'tunnels:state', status: TunnelStatus): void
  listen?: (onConnection: (sock: Socket) => void) => Server
  dial?: (port: number, host: string) => Socket
}

/** the SSH connection of a server, shared by its tunnels */
interface Link {
  client: TunnelClient | null
  ready: Promise<TunnelClient>
  users: Set<string>
}

/** two streams bridged together */
interface Bridge {
  a: Duplex
  b: Duplex
}

interface Running {
  def: TunnelDef
  state: TunnelStatus['state']
  error: string | null
  conns: Set<Bridge>
  server: Server | null
  boundPort: number | null
  link: Link | null
  lastError?: string
}

const LIVE: TunnelStatus['state'][] = ['starting', 'active']

const snapshot = (r: Running): TunnelStatus => ({
  ...{ id: r.def.id, serverId: r.def.serverId, state: r.state, error: r.error || null },
  ...{ connections: r.conns.size, boundPort: r.boundPort ?? null },
})

function closeBridge({ a, b }: Bridge): void {
  quietly(() => a.destroy())
  quietly(() => b.destroy())
}

/** -R: the server listens and sends each connection back */
const forwardIn = (client: TunnelClient, def: TunnelDef): Promise<number> =>
  new Promise((ok, ko) => {
    client.forwardIn(def.bindHost, def.bindPort, (e, p) =>
      e ? ko(new Error('tunnel.remote_refused')) : ok(def.bindPort || p),
    )
  })

export class Tunnels {
  /** tunnel id -> what it is doing */
  private readonly running = new Map<string, Running>()
  /** server id -> its SSH connection */
  private readonly links = new Map<string, Link>()
  private readonly deps: Required<TunnelDeps>

  constructor(deps: TunnelDeps) {
    const defaults = { send: () => {}, listen: net.createServer, dial: net.connect }
    this.deps = { ...defaults, ...deps } as Required<TunnelDeps>
  }

  private notify(r: Running): void {
    this.deps.send('tunnels:state', snapshot(r))
  }

  private current(r: Running): boolean {
    return this.running.get(r.def.id) === r
  }

  private link(serverId: string): Link {
    const known = this.links.get(serverId)
    if (known) return known
    const l: Link = { client: null, users: new Set(), ready: Promise.resolve(null as unknown as TunnelClient) }
    l.ready = Promise.resolve()
      .then(() => this.deps.connect(serverId))
      .then(
        client => this.linked(serverId, l, client),
        (e: unknown) => {
          if (this.links.get(serverId) === l) this.links.delete(serverId)
          throw e
        },
      )
    this.links.set(serverId, l)
    return l
  }

  private linked(serverId: string, l: Link, client: TunnelClient): TunnelClient {
    l.client = client
    client.on('tcp connection', (info, accept, reject) => this.incoming(l, info, { accept, reject }))
    client.on('close', () => {
      if (this.links.get(serverId) === l) this.links.delete(serverId)
      for (const id of [...l.users]) {
        const r = this.running.get(id)
        if (r) this.teardown(r, 'error', 'tunnel.connection_lost')
      }
    })
    return client
  }

  private release(r: Running): void {
    const l = r.link
    if (!l) return
    l.users.delete(r.def.id)
    r.link = null
    if (l.users.size) return
    if (this.links.get(r.def.serverId) === l) this.links.delete(r.def.serverId)
    l.client?.end()
  }

  /** remote tunnel: the server accepted a connection on the forwarded port */
  private incoming(l: Link, info: TcpInfo, { accept, reject }: { accept: () => Channel; reject: () => void }): void {
    const r = [...this.running.values()].find(
      x => x.link === l && x.def.type === 'remote' && x.state === 'active' && x.boundPort === info.destPort,
    )
    if (!r) return reject()
    const ch = accept()
    const sock = this.deps.dial(r.def.destPort ?? 0, r.def.destHost ?? '')
    this.track(r, sock, ch)
    sock.on('connect', () => ch.pipe(sock).pipe(ch))
    sock.on('error', (e: NodeJS.ErrnoException) => {
      r.lastError = e.code || e.message
      quietly(() => ch.close?.())
      ch.destroy()
    })
  }

  private track(r: Running, a: Duplex, b: Duplex): void {
    const item = { a, b }
    r.conns.add(item)
    this.notify(r)
    let gone = false
    const end = (): void => {
      if (gone) return
      gone = true
      r.conns.delete(item)
      closeBridge(item)
      if (this.current(r)) this.notify(r)
    }
    a.on('close', end)
    b.on('close', end)
    a.on('error', () => {})
    b.on('error', () => {})
  }

  private forward(r: Running, target: { host: string; port: number }, sock: Socket): Promise<Channel> {
    return new Promise((ok, ko) => {
      const client = r.link?.client
      if (!client) return ko(new Error('tunnel.connection_lost'))
      const from = sock.remoteAddress || '127.0.0.1'
      client.forwardOut(from, sock.remotePort || 0, target.host, target.port, (e, ch) => (e ? ko(e) : ok(ch)))
    })
  }

  /** a connection to a local (-L) or SOCKS (-D) port */
  private accept(r: Running, sock: Socket): void {
    if (r.def.type !== 'local') {
      socks5(sock, (h, p) => this.forward(r, { host: h, port: p }, sock).then(ch => (this.track(r, sock, ch), ch)))
      return
    }
    sock.pause()
    this.forward(r, { host: r.def.destHost ?? '', port: r.def.destPort ?? 0 }, sock).then(
      ch => {
        this.track(r, sock, ch)
        sock.pipe(ch).pipe(sock)
        sock.resume()
      },
      (e: unknown) => {
        r.lastError = messageOf(e)
        sock.destroy()
      },
    )
  }

  private async listenLocal(r: Running): Promise<number> {
    const server = this.deps.listen(sock => this.accept(r, sock))
    r.server = server
    await new Promise<void>((ok, ko) => {
      server.once('error', (e: NodeJS.ErrnoException) => ko(new Error(LISTEN_ERRORS[e.code ?? ''] ?? e.message)))
      server.listen(r.def.bindPort, r.def.bindHost, ok)
    })
    server.on('error', () => {})
    return (server.address() as AddressInfo).port
  }

  private unforward(r: Running): void {
    const client = r.link?.client
    if (r.def.type !== 'remote' || !client || r.boundPort == null || r.state !== 'active') return
    const bound = r.boundPort
    quietly(() => client.unforwardIn(r.def.bindHost, bound, () => {}))
  }

  private teardown(r: Running, state: TunnelStatus['state'], error?: string): void {
    if (r.server) quietly(() => r.server?.close())
    r.server = null
    this.unforward(r)
    for (const c of r.conns) closeBridge(c)
    r.conns.clear()
    this.release(r)
    Object.assign(r, { state, error: error || null, boundPort: null })
    if (state === 'stopped') this.running.delete(r.def.id)
    this.notify(r)
  }

  async start(raw: unknown): Promise<TunnelStatus> {
    const def = normalize(raw)
    const old = this.running.get(def.id)
    if (old && LIVE.includes(old.state)) return snapshot(old)
    const r: Running = {
      def,
      state: 'starting',
      error: null,
      conns: new Set(),
      server: null,
      boundPort: null,
      link: null,
    }
    this.running.set(def.id, r)
    this.notify(r)
    try {
      const l = this.link(def.serverId)
      l.users.add(def.id)
      r.link = l
      const client = await l.ready
      if (!this.current(r) || r.state !== 'starting') throw new Error('tunnel.cancelled')
      r.boundPort = def.type === 'remote' ? await forwardIn(client, def) : await this.listenLocal(r)
      if (!this.current(r)) {
        const bound = r.boundPort
        if (def.type === 'remote') quietly(() => client.unforwardIn(def.bindHost, bound, () => {}))
        throw new Error('tunnel.cancelled')
      }
      r.state = 'active'
      this.notify(r)
      return snapshot(r)
    } catch (e) {
      if (this.current(r)) this.teardown(r, 'error', messageOf(e))
      throw e
    }
  }

  stop(id: string): void {
    const r = this.running.get(id)
    if (r) this.teardown(r, 'stopped')
  }

  states(): TunnelStatus[] {
    return [...this.running.values()].map(snapshot)
  }

  stopServer(serverId: string): void {
    for (const r of [...this.running.values()]) if (r.def.serverId === serverId) this.stop(r.def.id)
  }

  stopAll(): void {
    for (const id of [...this.running.keys()]) this.stop(id)
  }

  isRunning(id: string): boolean {
    const state = this.running.get(id)?.state
    return !!state && LIVE.includes(state)
  }
}

export const createTunnels = (deps: TunnelDeps): Tunnels => new Tunnels(deps)

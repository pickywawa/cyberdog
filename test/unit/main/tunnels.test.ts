// SSH tunnels: definitions, then local, SOCKS5 and remote forwarding over real sockets through a fake SSH client,
// and their cleanup. The cases of "running tunnels" follow each other: they share the SSH connections.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import net, { type AddressInfo } from 'node:net'
import {
  createTunnels,
  describe as describeTunnel,
  exposed,
  normalize,
  type Channel,
  type TcpInfo,
  type TunnelClient,
} from '../../../src/main/features/tunnels/tunnels'
import type { TunnelStatus } from '../../../src/shared/workspace/types'

const portOf = (server: net.Server) => (server.address() as AddressInfo).port

describe('tunnel definitions', () => {
  const local = { serverId: 's', type: 'local', destHost: 'a', destPort: 1 }

  it('refuses an unknown type, a port out of range and a host with spaces', () => {
    expect(() => normalize({ serverId: 's', type: 'nope', bindPort: 1 })).toThrow(/tunnel.invalid_type/)
    expect(() => normalize({ ...local, bindPort: 70000 })).toThrow(/tunnel.invalid_port/)
    expect(() => normalize({ ...local, bindPort: 0 })).toThrow(/tunnel.invalid_port/)
    expect(() => normalize({ ...local, bindPort: 80, destHost: 'a b' })).toThrow(/tunnel.invalid_host/)
  })

  it('keeps only the known fields, trims the host and binds to the loopback by default', () => {
    const l = normalize({ ...local, bindPort: '5433', destHost: ' db.internal ', destPort: 5432, extra: 'x' })
    expect(Object.keys(l).sort()).toEqual([
      'auto',
      'bindHost',
      'bindPort',
      'destHost',
      'destPort',
      'id',
      'name',
      'serverId',
      'type',
    ])
    expect(l).toMatchObject({ bindHost: '127.0.0.1', bindPort: 5433, destHost: 'db.internal' })
    expect(describeTunnel(l)).toBe('127.0.0.1:5433 → db.internal:5432')
    expect(exposed(l)).toBe(false)
  })

  it('drops the destination of a SOCKS5 tunnel and flags one open to the network', () => {
    const d = normalize({ serverId: 's', type: 'dynamic', bindPort: 1080, bindHost: '0.0.0.0', destHost: 'ignored' })
    expect(d.destHost).toBeUndefined()
    expect(exposed(d)).toBe(true)
  })

  it('binds a remote tunnel to the server loopback, and unwraps IPv6 addresses', () => {
    const remote = normalize({ serverId: 's', type: 'remote', bindPort: 0, destHost: 'localhost', destPort: 3000 })
    expect(remote.bindHost).toBe('localhost')
    const v6 = normalize({ ...local, bindPort: 1, bindHost: '[::1]', destHost: '[fe80::1]', destPort: 2 })
    expect(v6.destHost).toBe('fe80::1')
  })
})

/** an SSH client whose forwardOut dials for real and whose forwardIn listens for real */
class FakeClient extends EventEmitter implements TunnelClient {
  ended = false
  readonly forwards = new Map<number, net.Server>()
  /** the destinations dialed */
  readonly opened: string[] = []

  forwardOut(_ip: string, _port: number, host: string, port: number, cb: (e: Error | undefined, c: Channel) => void) {
    this.opened.push(`${host}:${port}`)
    if (host === 'refused.example') return cb(new Error('Connection refused'), null as never)
    const socket = net.connect(port, host === 'localhost' ? '127.0.0.1' : host)
    socket.once('connect', () => cb(undefined, socket))
    socket.once('error', error => cb(error, socket))
  }

  forwardIn(_host: string, bindPort: number, cb: (e: Error | undefined, port: number) => void) {
    const server = net.createServer(socket => {
      socket.pause()
      const info: TcpInfo = { destPort: portOf(server) }
      this.emit(
        'tcp connection',
        info,
        () => socket,
        () => socket.destroy(),
      )
    })
    server.listen(bindPort, '127.0.0.1', () => {
      this.forwards.set(portOf(server), server)
      cb(undefined, portOf(server))
    })
  }

  unforwardIn(_host: string, port: number, cb?: () => void) {
    this.forwards.get(port)?.close()
    this.forwards.delete(port)
    cb?.()
  }

  end() {
    if (this.ended) return
    this.ended = true
    for (const server of this.forwards.values()) server.close()
    this.emit('close')
  }
}

const listenOn = (server: net.Server) =>
  new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve(portOf(server))))

const freePort = () =>
  new Promise<number>(resolve => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const port = portOf(server)
      server.close(() => resolve(port))
    })
  })

/** sends a payload and resolves to as many bytes as came back */
const roundTrip = (port: number, payload: string) =>
  new Promise<string>((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    let got = Buffer.alloc(0)
    socket.on('data', (chunk: Buffer) => {
      got = Buffer.concat([got, chunk])
      if (got.length >= payload.length) {
        socket.end()
        resolve(got.toString())
      }
    })
    socket.on('error', reject)
    socket.on('connect', () => socket.write(payload))
  })

/** a SOCKS5 client: no login, a domain name; resolves to the reply code and what came back */
const socksRoundTrip = (port: number, host: string, destPort: number, payload: string) =>
  new Promise<{ code: number; data?: string }>((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    let stage: 'greeting' | 'request' | 'data' = 'greeting'
    let got = Buffer.alloc(0)
    socket.on('error', reject)
    socket.on('connect', () => socket.write(Buffer.from([5, 1, 0])))
    socket.on('data', (chunk: Buffer) => {
      got = Buffer.concat([got, chunk])
      if (stage === 'greeting' && got.length >= 2) {
        if (got[0] !== 5 || got[1] !== 0) return reject(new Error('greeting refused'))
        got = got.subarray(2)
        stage = 'request'
        const name = Buffer.from(host)
        socket.write(
          Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), name, Buffer.from([destPort >> 8, destPort & 255])]),
        )
      }
      if (stage === 'request' && got.length >= 10) {
        const code = got[1] ?? -1
        got = got.subarray(10)
        stage = 'data'
        if (code !== 0) {
          socket.destroy()
          return resolve({ code })
        }
        socket.write(payload)
      }
      if (stage === 'data' && got.length >= payload.length) {
        socket.end()
        resolve({ code: 0, data: got.toString() })
      }
    })
  })

describe('running tunnels', () => {
  const echo = net.createServer(socket => socket.pipe(socket))
  const clients: FakeClient[] = []
  const events: TunnelStatus[] = []
  let connects = 0
  let echoPort = 0
  const tunnels = createTunnels({
    connect: async serverId => {
      connects++
      if (serverId === 'down') throw new Error('ECONNREFUSED')
      const client = new FakeClient()
      clients.push(client)
      return client
    },
    send: (_channel, status) => events.push(status),
  })
  const stateOf = (id: string) => tunnels.states().find(s => s.id === id)
  const local = { id: 'L', serverId: 'srv', type: 'local', bindPort: 0, destHost: '127.0.0.1', destPort: 0 }
  const dynamic = { id: 'D', serverId: 'srv', type: 'dynamic', bindPort: 0 }

  beforeAll(async () => {
    echoPort = await listenOn(echo)
    local.destPort = echoPort
    local.bindPort = await freePort()
    dynamic.bindPort = await freePort()
  })
  afterAll(() => {
    tunnels.stopAll()
    echo.close()
  })

  it('forwards a local port to a destination behind the server', async () => {
    expect((await tunnels.start(local)).state).toBe('active')
    expect(await roundTrip(local.bindPort, 'hello')).toBe('hello')
    expect(events.some(e => e.id === 'L' && e.state === 'active')).toBe(true)
  })

  it('runs SOCKS5 over the same SSH connection, and reports a refused destination', async () => {
    await tunnels.start(dynamic)
    expect(connects).toBe(1)
    expect(await socksRoundTrip(dynamic.bindPort, 'localhost', echoPort, 'via socks')).toEqual({
      code: 0,
      data: 'via socks',
    })
    expect(clients[0]?.opened).toContain(`localhost:${echoPort}`)
    expect((await socksRoundTrip(dynamic.bindPort, 'refused.example', 80, 'x')).code).toBe(5)
  })

  it('refuses a port already taken with a clear error', async () => {
    const twice = { ...local, id: 'L2', destHost: 'a', destPort: 1 }
    await expect(tunnels.start(twice)).rejects.toThrow(/tunnel.port_in_use/)
    expect(stateOf('L2')?.state).toBe('error')
  })

  it('forwards a server-side port to a local service', async () => {
    const remote = await tunnels.start({
      id: 'R',
      serverId: 'srv',
      type: 'remote',
      bindPort: 0,
      destHost: '127.0.0.1',
      destPort: echoPort,
    })
    expect(remote.boundPort).toBeGreaterThan(0)
    expect(await roundTrip(remote.boundPort!, 'remote')).toBe('remote')
  })

  it('closes the SSH connection with the last tunnel of its server', async () => {
    tunnels.stop('L')
    tunnels.stop('R')
    expect(clients[0]?.ended).toBe(false)
    tunnels.stop('D')
    expect(clients[0]?.ended).toBe(true)
    await expect(roundTrip(local.bindPort, 'x')).rejects.toThrow(/ECONNREFUSED/)
  })

  it('puts the tunnels of a lost connection in error', async () => {
    await tunnels.start(local)
    clients[1]?.end()
    await expect.poll(() => stateOf('L')?.state).toBe('error')
    expect(stateOf('L')?.error).toBe('tunnel.connection_lost')
  })

  it('reports a server that cannot be reached, and forgets every tunnel once all are stopped', async () => {
    await expect(tunnels.start({ id: 'X', serverId: 'down', type: 'dynamic', bindPort: 1 })).rejects.toThrow(
      /ECONNREFUSED/,
    )
    tunnels.stopAll()
    expect(tunnels.states()).toEqual([])
  })
})

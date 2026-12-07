// @ts-nocheck -- ported JavaScript scenario: its fake SSH client and sockets are loosely typed
import { it } from 'vitest'
import assert from 'node:assert'
import net from 'node:net'
import { EventEmitter } from 'node:events'
import * as typed1 from '../../../src/main/features/tunnels/tunnels'

// loose data on purpose: the modules are called untyped
const { normalize, describe, exposed, createTunnels }: any = typed1

it('SSH tunnels', async () => {
  // SSH tunnels: definitions, local and SOCKS5 forwarding over real sockets, remote forwarding, cleanup.

  // ---------- definitions ----------
  assert.throws(() => normalize({ serverId: 's', type: 'nope', bindPort: 1 }), /tunnel.invalid_type/)
  assert.throws(
    () => normalize({ serverId: 's', type: 'local', bindPort: 70000, destHost: 'a', destPort: 1 }),
    /tunnel.invalid_port/,
  )
  assert.throws(
    () => normalize({ serverId: 's', type: 'local', bindPort: 80, destHost: 'a b', destPort: 1 }),
    /tunnel.invalid_host/,
  )
  assert.throws(
    () => normalize({ serverId: 's', type: 'local', bindPort: 0, destHost: 'a', destPort: 1 }),
    /tunnel.invalid_port/,
  )
  const l = normalize({
    serverId: 's',
    type: 'local',
    bindPort: '5433',
    destHost: ' db.internal ',
    destPort: 5432,
    extra: 'x',
  })
  assert.deepStrictEqual(Object.keys(l).sort(), [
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
  assert.strictEqual(l.bindHost, '127.0.0.1')
  assert.strictEqual(l.destHost, 'db.internal')
  assert.strictEqual(describe(l), '127.0.0.1:5433 → db.internal:5432')
  assert.strictEqual(exposed(l), false)
  const d = normalize({ serverId: 's', type: 'dynamic', bindPort: 1080, bindHost: '0.0.0.0', destHost: 'ignored' })
  assert.strictEqual(d.destHost, undefined)
  assert.strictEqual(exposed(d), true)
  assert.strictEqual(
    normalize({ serverId: 's', type: 'remote', bindPort: 0, destHost: 'localhost', destPort: 3000 }).bindHost,
    'localhost',
  )
  assert.strictEqual(
    normalize({ serverId: 's', type: 'local', bindPort: 1, bindHost: '[::1]', destHost: '[fe80::1]', destPort: 2 })
      .destHost,
    'fe80::1',
  )

  // ---------- fake SSH client: forwardOut dials for real, forwardIn listens for real ----------
  class FakeClient extends EventEmitter {
    constructor() {
      super()
      this.ended = false
      this.forwards = new Map()
      this.opened = []
    }
    forwardOut(_sh, _sp, host, port, cb) {
      this.opened.push(`${host}:${port}`)
      if (host === 'refused.example') return cb(new Error('Connection refused'))
      const s = net.connect(port, host === 'localhost' ? '127.0.0.1' : host)
      s.once('connect', () => cb(null, s))
      s.once('error', e => cb(e))
    }
    forwardIn(bindHost, bindPort, cb) {
      const srv = net.createServer(sock => {
        sock.pause()
        this.emit(
          'tcp connection',
          { destIP: bindHost, destPort: srv.address().port, srcIP: '127.0.0.1', srcPort: sock.remotePort },
          () => sock,
          () => sock.destroy(),
        )
      })
      srv.listen(bindPort, '127.0.0.1', () => {
        this.forwards.set(srv.address().port, srv)
        cb(null, srv.address().port)
      })
    }
    unforwardIn(_h, port, cb) {
      this.forwards.get(port)?.close()
      this.forwards.delete(port)
      cb?.()
    }
    end() {
      if (this.ended) return
      this.ended = true
      for (const s of this.forwards.values()) s.close()
      this.emit('close')
    }
  }

  const echo = net.createServer(s => s.pipe(s))
  const listenOn = srv => new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)))
  const roundTrip = (port, payload, preface) =>
    new Promise((ok, ko) => {
      const s = net.connect(port, '127.0.0.1')
      let got = Buffer.alloc(0)
      s.on('data', c => {
        got = Buffer.concat([got, c])
        if (got.length >= (preface || 0) + payload.length) {
          s.end()
          ok(got)
        }
      })
      s.on('error', ko)
      s.on('connect', () => s.write(payload))
    })
  const socksRoundTrip = (port, host, dport, payload) =>
    new Promise((ok, ko) => {
      const s = net.connect(port, '127.0.0.1')
      let stage = 0,
        got = Buffer.alloc(0)
      s.on('error', ko)
      s.on('connect', () => s.write(Buffer.from([5, 1, 0])))
      s.on('data', c => {
        got = Buffer.concat([got, c])
        if (stage === 0 && got.length >= 2) {
          assert.deepStrictEqual([...got.subarray(0, 2)], [5, 0])
          got = got.subarray(2)
          stage = 1
          const name = Buffer.from(host)
          const req = Buffer.concat([
            Buffer.from([5, 1, 0, 3, name.length]),
            name,
            Buffer.from([dport >> 8, dport & 255]),
          ])
          s.write(req)
        }
        if (stage === 1 && got.length >= 10) {
          const code = got[1]
          got = got.subarray(10)
          stage = 2
          if (code !== 0) {
            s.destroy()
            ok({ code })
            return
          }
          s.write(payload)
        }
        if (stage === 2 && got.length >= payload.length) {
          s.end()
          ok({ code: 0, data: got })
        }
      })
    })
  const wait = (cond, ms = 2000) =>
    new Promise((ok, ko) => {
      const t0 = Date.now()
      const tick = () => (cond() ? ok() : Date.now() - t0 > ms ? ko(new Error('timeout')) : setTimeout(tick, 10))
      tick()
    })

  await (async () => {
    const echoPort = await listenOn(echo)
    const clients: any[] = [],
      events = []
    let connects = 0
    const tunnels = createTunnels({
      connect: async sid => {
        connects++
        if (sid === 'down') throw new Error('ECONNREFUSED')
        const c = new FakeClient()
        clients.push(c)
        return c
      },
      send: (ch, p) => events.push(p),
    })

    // local forwarding
    const loc = normalize({
      id: 'L',
      serverId: 'srv',
      type: 'local',
      bindPort: 1,
      destHost: '127.0.0.1',
      destPort: echoPort,
    })
    loc.bindPort = await new Promise(ok => {
      const s = net.createServer()
      s.listen(0, '127.0.0.1', () => {
        const p = s.address().port
        s.close(() => ok(p))
      })
    })
    const st = await tunnels.start(loc)
    assert.strictEqual(st.state, 'active')
    assert.strictEqual((await roundTrip(loc.bindPort, Buffer.from('hello'))).toString(), 'hello')
    assert.ok(events.some(e => e.id === 'L' && e.state === 'active'))

    // SOCKS5 on the same server shares the SSH connection
    const dyn = { id: 'D', serverId: 'srv', type: 'dynamic', bindPort: 0 }
    dyn.bindPort = await new Promise(ok => {
      const s = net.createServer()
      s.listen(0, '127.0.0.1', () => {
        const p = s.address().port
        s.close(() => ok(p))
      })
    })
    await tunnels.start(dyn)
    assert.strictEqual(connects, 1, 'one SSH connection per server')
    const r = await socksRoundTrip(dyn.bindPort, 'localhost', echoPort, Buffer.from('via socks'))
    assert.strictEqual(r.code, 0)
    assert.strictEqual(r.data.toString(), 'via socks')
    assert.ok(clients[0].opened.includes(`localhost:${echoPort}`))
    assert.strictEqual((await socksRoundTrip(dyn.bindPort, 'refused.example', 80, Buffer.from('x'))).code, 5)

    // the same port twice: a clear error
    await assert.rejects(
      tunnels.start({ id: 'L2', serverId: 'srv', type: 'local', bindPort: loc.bindPort, destHost: 'a', destPort: 1 }),
      /tunnel.port_in_use/,
    )
    assert.strictEqual(tunnels.states().find(s => s.id === 'L2').state, 'error')

    // remote forwarding: a connection to the "server side" port reaches the local echo service
    const rem = await tunnels.start({
      id: 'R',
      serverId: 'srv',
      type: 'remote',
      bindPort: 0,
      destHost: '127.0.0.1',
      destPort: echoPort,
    })
    assert.ok(rem.boundPort > 0)
    assert.strictEqual((await roundTrip(rem.boundPort, Buffer.from('remote'))).toString(), 'remote')

    // stopping the last tunnel of a server closes its SSH connection
    tunnels.stop('L')
    tunnels.stop('R')
    assert.strictEqual(clients[0].ended, false)
    tunnels.stop('D')
    assert.strictEqual(clients[0].ended, true)
    await assert.rejects(roundTrip(loc.bindPort, Buffer.from('x')), /ECONNREFUSED/)

    // a lost connection puts its tunnels in error
    await tunnels.start(loc)
    clients[1].end()
    await wait(() => tunnels.states().find(s => s.id === 'L')?.state === 'error')
    assert.strictEqual(tunnels.states().find(s => s.id === 'L').error, 'tunnel.connection_lost')

    // a server that cannot be reached
    await assert.rejects(tunnels.start({ id: 'X', serverId: 'down', type: 'dynamic', bindPort: 1 }), /ECONNREFUSED/)

    tunnels.stopAll()
    assert.deepStrictEqual(tunnels.states(), [])
    echo.close()
  })()
})

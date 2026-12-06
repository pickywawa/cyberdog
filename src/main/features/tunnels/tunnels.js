// SSH port forwarding: local (-L), remote (-R) and dynamic SOCKS5 (-D) tunnels.
// Each server gets one dedicated SSH connection, shared by all of its running tunnels and closed with the last one.
const net = require('net')
const crypto = require('crypto')

const TYPES = ['local', 'remote', 'dynamic']
const HOST = /^[A-Za-z0-9._:\-\[\]%]{1,255}$/
const fail = code => { throw new Error(code) }
const port = (v, allowZero = false) => { const n = Number(v); if (!Number.isInteger(n) || n < (allowZero ? 0 : 1) || n > 65535) fail('tunnel.invalid_port'); return n }
const host = v => { const s = String(v ?? '').trim(); if (!HOST.test(s)) fail('tunnel.invalid_host'); return s.replace(/^\[|\]$/g, '') }

// A saved tunnel definition, checked and reduced to its known fields.
function normalize(d) {
  if (!d || typeof d !== 'object') fail('tunnel.invalid')
  const type = TYPES.includes(d.type) ? d.type : fail('tunnel.invalid_type')
  if (typeof d.serverId !== 'string' || !d.serverId || d.serverId.length > 128) fail('tunnel.invalid')
  const out = {
    id: typeof d.id === 'string' && d.id && d.id.length <= 128 ? d.id : crypto.randomUUID(),
    serverId: d.serverId,
    type,
    name: String(d.name || '').trim().slice(0, 120),
    bindHost: d.bindHost === undefined || d.bindHost === '' ? (type === 'remote' ? 'localhost' : '127.0.0.1') : host(d.bindHost),
    bindPort: port(d.bindPort, type === 'remote'),
    auto: d.auto === true,
  }
  if (type !== 'dynamic') { out.destHost = host(d.destHost); out.destPort = port(d.destPort) }
  return out
}
// How a tunnel reads in a list: "127.0.0.1:5433 → db.internal:5432"
const describe = d => d.type === 'dynamic' ? `SOCKS5 ${d.bindHost}:${d.bindPort}` : d.type === 'local'
  ? `${d.bindHost}:${d.bindPort} → ${d.destHost}:${d.destPort}`
  : `${d.bindHost}:${d.bindPort} ⇠ ${d.destHost}:${d.destPort}`
const exposed = d => !['127.0.0.1', 'localhost', '::1'].includes(d.bindHost)

// ---------- SOCKS5 (RFC 1928): no authentication, CONNECT only ----------
// Reads the handshake from the socket, then calls open(host, port) -> Promise<Duplex>; resolves once data flows.
function socks5(sock, open) {
  let buf = Buffer.alloc(0), stage = 0, done = false
  const reply = code => Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0])
  const stop = () => { done = true; sock.removeListener('data', onData) }
  const onData = chunk => {
    if (done) return
    buf = Buffer.concat([buf, chunk])
    if (buf.length > 600) { stop(); sock.destroy(); return }
    if (stage === 0) {
      if (buf.length < 2) return
      if (buf[0] !== 5) { stop(); sock.destroy(); return }
      const n = buf[1]
      if (buf.length < 2 + n) return
      const methods = buf.subarray(2, 2 + n)
      buf = buf.subarray(2 + n)
      if (!methods.includes(0)) { stop(); sock.end(Buffer.from([5, 0xff])); return }
      sock.write(Buffer.from([5, 0]))
      stage = 1
    }
    if (stage === 1) {
      if (buf.length < 5) return
      if (buf[0] !== 5) { stop(); sock.destroy(); return }
      if (buf[1] !== 1) { stop(); sock.end(reply(7)); return } // command not supported
      let addr, at
      if (buf[3] === 1) { if (buf.length < 10) return; addr = [...buf.subarray(4, 8)].join('.'); at = 8 }
      else if (buf[3] === 3) { const n = buf[4]; if (buf.length < 7 + n) return; addr = buf.subarray(5, 5 + n).toString('utf8'); at = 5 + n }
      else if (buf[3] === 4) { if (buf.length < 22) return; const b = buf.subarray(4, 20); addr = Array.from({ length: 8 }, (_, i) => b.readUInt16BE(i * 2).toString(16)).join(':'); at = 20 }
      else { stop(); sock.end(reply(8)); return } // address type not supported
      const dport = buf.readUInt16BE(at)
      const rest = buf.subarray(at + 2)
      stop()
      sock.pause()
      open(addr, dport).then(ch => {
        sock.write(reply(0))
        if (rest.length) ch.write(rest)
        sock.pipe(ch).pipe(sock)
        sock.resume()
      }, () => { if (!sock.destroyed) sock.end(reply(5)) }) // connection refused
    }
  }
  sock.on('data', onData)
}

// connect(serverId) -> Promise<ssh2 Client>; send(channel, payload) informs the window.
function createTunnels({ connect, send = () => {}, listen = net.createServer, dial = net.connect }) {
  const running = new Map() // tunnel id -> { def, state, error, conns, server, boundPort, link }
  const links = new Map() // server id -> { client, ready: Promise, users: Set<tunnel id> }

  const snapshot = r => ({ id: r.def.id, serverId: r.def.serverId, state: r.state, error: r.error || null, connections: r.conns.size, boundPort: r.boundPort ?? null })
  const notify = r => send('tunnels:state', snapshot(r))

  function link(serverId) {
    let l = links.get(serverId)
    if (l) return l
    l = { client: null, users: new Set() }
    l.ready = Promise.resolve().then(() => connect(serverId)).then(client => {
      l.client = client
      client.on('tcp connection', (info, accept, reject) => incoming(l, info, accept, reject))
      client.on('close', () => {
        if (links.get(serverId) === l) links.delete(serverId)
        for (const id of [...l.users]) { const r = running.get(id); if (r) teardown(r, 'error', 'tunnel.connection_lost') }
      })
      return client
    }, e => { if (links.get(serverId) === l) links.delete(serverId); throw e })
    links.set(serverId, l)
    return l
  }
  function release(r) {
    const l = r.link
    if (!l) return
    l.users.delete(r.def.id)
    r.link = null
    if (!l.users.size) { if (links.get(r.def.serverId) === l) links.delete(r.def.serverId); l.client?.end() }
  }

  // remote tunnel: the server accepted a connection on the forwarded port
  function incoming(l, info, accept, reject) {
    const r = [...running.values()].find(x => x.link === l && x.def.type === 'remote' && x.state === 'active' && x.boundPort === info.destPort)
    if (!r) return reject()
    const ch = accept()
    const sock = dial(r.def.destPort, r.def.destHost)
    track(r, sock, ch)
    sock.on('connect', () => { ch.pipe(sock).pipe(ch) })
    sock.on('error', e => { r.lastError = e.code || e.message; ch.close?.(); ch.destroy?.() })
  }
  function track(r, a, b) {
    const item = { a, b }
    r.conns.add(item)
    notify(r)
    let gone = false
    const end = () => { if (gone) return; gone = true; r.conns.delete(item); try { a.destroy() } catch {} try { b.destroy?.() ?? b.close?.() } catch {} if (running.get(r.def.id) === r) notify(r) }
    a.on('close', end); b.on('close', end); a.on('error', () => {}); b.on('error', () => {})
  }
  function forward(r, host, dport, sock) {
    return new Promise((ok, ko) => {
      const client = r.link?.client
      if (!client) return ko(new Error('tunnel.connection_lost'))
      client.forwardOut(sock.remoteAddress || '127.0.0.1', sock.remotePort || 0, host, dport, (e, ch) => e ? ko(e) : ok(ch))
    })
  }

  function teardown(r, state, error) {
    if (r.server) { try { r.server.close() } catch {} r.server = null }
    if (r.def.type === 'remote' && r.link?.client && r.boundPort != null && r.state === 'active') { try { r.link.client.unforwardIn(r.def.bindHost, r.boundPort, () => {}) } catch {} }
    for (const c of r.conns) { try { c.a.destroy() } catch {} try { c.b.destroy?.() ?? c.b.close?.() } catch {} }
    r.conns.clear()
    release(r)
    r.state = state; r.error = error || null; r.boundPort = null
    if (state === 'stopped') running.delete(r.def.id)
    send('tunnels:state', snapshot(r))
  }

  async function start(raw) {
    const def = normalize(raw)
    const old = running.get(def.id)
    if (old && ['starting', 'active'].includes(old.state)) return snapshot(old)
    const r = { def, state: 'starting', error: null, conns: new Set(), server: null, boundPort: null, link: null }
    running.set(def.id, r)
    notify(r)
    try {
      const l = link(def.serverId)
      l.users.add(def.id)
      r.link = l
      const client = await l.ready
      if (running.get(def.id) !== r || r.state !== 'starting') throw new Error('tunnel.cancelled')
      if (def.type === 'remote') {
        r.boundPort = await new Promise((ok, ko) => client.forwardIn(def.bindHost, def.bindPort, (e, p) => e ? ko(new Error('tunnel.remote_refused')) : ok(def.bindPort || p)))
      } else {
        const server = listen(sock => {
          if (def.type === 'local') {
            sock.pause()
            forward(r, def.destHost, def.destPort, sock).then(ch => { track(r, sock, ch); sock.pipe(ch).pipe(sock); sock.resume() }, e => { r.lastError = e.message; sock.destroy() })
          } else {
            socks5(sock, (h, p) => forward(r, h, p, sock).then(ch => { track(r, sock, ch); return ch }))
          }
        })
        r.server = server
        await new Promise((ok, ko) => {
          server.once('error', e => ko(new Error(e.code === 'EADDRINUSE' ? 'tunnel.port_in_use' : e.code === 'EACCES' ? 'tunnel.port_denied' : e.message)))
          server.listen(def.bindPort, def.bindHost, ok)
        })
        server.on('error', () => {})
        r.boundPort = server.address().port
      }
      if (running.get(def.id) !== r) {
        if (def.type === 'remote') try { client.unforwardIn(def.bindHost, r.boundPort, () => {}) } catch {}
        throw new Error('tunnel.cancelled')
      }
      r.state = 'active'
      notify(r)
      return snapshot(r)
    } catch (e) {
      if (running.get(def.id) === r) teardown(r, 'error', e.message)
      throw e
    }
  }

  function stop(id) { const r = running.get(id); if (r) teardown(r, 'stopped') }
  return {
    start,
    stop,
    states: () => [...running.values()].map(snapshot),
    stopServer: serverId => { for (const r of [...running.values()]) if (r.def.serverId === serverId) stop(r.def.id) },
    stopAll: () => { for (const id of [...running.keys()]) stop(id) },
    isRunning: id => ['starting', 'active'].includes(running.get(id)?.state),
  }
}

module.exports = { normalize, describe, exposed, socks5, createTunnels, TYPES }

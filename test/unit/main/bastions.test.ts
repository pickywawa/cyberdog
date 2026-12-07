// Routes through bastions: the route rules, then fake SSH clients for trust prompts, interactive MFA, refusals,
// cancellation, permission leases and chains of several bastions.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createRoutes } from '../../../src/main/features/workspace/bastions/routes'
import { access, validate, chain, type RouteServer } from '../../../src/main/features/workspace/bastions/route-model'
import type { SecretStorage } from '../../../src/main/features/workspace/sealed-file'
import type { HopClient } from '../../../src/main/features/workspace/bastions/route-session'

/** a fake SSH client as the tests see it */
interface FakeClient {
  ended: boolean
  config: any
  end(): void
}
/** an event sent to the window */
type Sent = { name: string; [field: string]: any }
/** opens a route outside a test: the fake client of the last hop */
async function openRoute(routes: ReturnType<typeof createRoutes>, server: RouteServer) {
  const client = await routes.open(server)
  assert(!('ok' in client))
  return client as HopClient & FakeClient
}

const b: RouteServer = { id: 'b', name: 'Bastion', host: 'jump.test', port: 22, user: 'jump' },
  target: RouteServer = {
    id: 't',
    name: 'Target',
    host: 'private.test',
    port: 22,
    user: 'deploy',
    networkAccess: { version: 1, mode: 'bastion', bastionId: 'b' },
  }
const storage: SecretStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from(Buffer.from(s).map(x => x ^ 51)),
  decryptString: data => Buffer.from(data.map(x => x ^ 51)).toString(),
}
function fixture({
  mfa = false,
  hold = false,
  denied = false,
  sftpError = false,
  authorize = async () => {},
  permissionTTL = 60000,
  promptTimeout = 120000,
} = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-route-unit-')),
    events: Sent[] = [],
    clients: FakeClient[] = []
  let routes: ReturnType<typeof createRoutes>,
    version = 'ab'.repeat(32)
  class Client extends EventEmitter implements FakeClient {
    ended = false
    config: any
    constructor() {
      super()
      clients.push(this)
    }
    connect(config: any) {
      this.config = config
      assert.equal(config.agentForward, false)
      assert.equal(config.readyTimeout, 0)
      setImmediate(() =>
        config.hostVerifier(version, (accept: boolean) => {
          if (!accept) {
            this.emit('error', Error('untrusted'))
            return
          }
          if (mfa && config.host === 'jump.test')
            this.emit(
              'keyboard-interactive',
              'n',
              'OTP',
              'en',
              [
                { prompt: 'OTP', echo: false },
                { prompt: 'Reason', echo: true },
              ],
              (answers: string[]) => {
                assert.deepEqual(answers, ['123456', 'test'])
                this.emit('ready')
              },
            )
          else this.emit('ready')
        }),
      )
      return this
    }
    forwardOut(
      _host: string,
      _port: number,
      host: string,
      port: number,
      cb: (e: Error | undefined, c: PassThrough) => void,
    ) {
      assert.equal(host, 'private.test')
      assert.equal(port, 22)
      setImmediate(() => cb(denied ? Error('raw secret must not escape') : undefined, new PassThrough()))
    }
    sftp(cb: (e: Error | undefined, sftp: { end(): void }) => void) {
      setImmediate(() => cb(sftpError ? Error('secret server error') : undefined, { end() {} }))
    }
    end() {
      if (!this.ended) {
        this.ended = true
        this.emit('close')
      }
    }
    destroy() {
      this.end()
    }
  }
  routes = createRoutes({
    Client,
    utils: { parseKey: () => ({}) },
    authorize,
    resolve: async () => ({ target, bastion: b }),
    credentials: async () => ({ password: 'password-never-in-event' }),
    send: (name: string, e: any) => {
      events.push({ name, ...e })
      if (name === 'bastions:challenge' && !hold)
        setImmediate(() =>
          routes.respond(e.id, { accept: true, responses: e.type === 'authentication' ? ['123456', 'test'] : [] }),
        )
    },
    storage,
    directory,
    promptTimeout,
    permissionTTL,
    networkTimeout: 1000,
  })
  return {
    routes,
    events,
    clients,
    rotate: () => (version = 'cd'.repeat(32)),
    cleanup: () => {
      routes.closeAll()
      fs.rmSync(directory, { recursive: true, force: true })
    },
  }
}
test('route validation denies malformed, self, cross-scope, loops and overlong chains', () => {
  for (const value of [
    { mode: 'bastion', bastionId: 'b' },
    { version: 1, mode: 'direct', bastionId: 'b' },
    { version: 1, mode: 'bastion', bastionId: 'b', token: 'secret' },
  ])
    assert.throws(() => access(value), /invalid_route/)
  assert.equal(validate(target, [b]), b)
  assert.equal(validate({ ...target, id: undefined }, [b]), b)
  assert.throws(
    () => validate({ ...target, networkAccess: { version: 1, mode: 'bastion', bastionId: 't' } }, [target]),
    /missing/,
  )
  assert.throws(() => validate({ ...target, teamId: 'other' }, [b]), /scope/)
  assert.throws(
    () => validate(target, [{ ...b, networkAccess: { version: 1, mode: 'bastion', bastionId: 'z' } }]),
    /missing/,
  )
  // a bastion may go through another bastion: the hops come in dialing order
  const via = (id: string) => ({ version: 1, mode: 'bastion', bastionId: id }),
    edge: RouteServer = { id: 'e', name: 'Edge', host: 'edge.test', port: 22, user: 'edge' },
    inner = { ...b, networkAccess: via('e') }
  assert.deepEqual(
    chain(target, [inner, edge]).map(h => h.id),
    ['e', 'b'],
  )
  assert.equal(validate(target, [inner, edge])?.id, 'b')
  assert.throws(() => validate(target, [{ ...b, networkAccess: via('t') }, target]), /loop/)
  assert.throws(
    () =>
      validate(target, [
        { ...b, networkAccess: via('e') },
        { ...edge, networkAccess: via('b') },
      ]),
    /loop/,
  )
  const many = Array.from({ length: 6 }, (_, i): RouteServer => ({
    id: 'h' + i,
    host: 'h' + i + '.test',
    port: 22,
    user: 'u',
    networkAccess: i < 5 ? via('h' + (i + 1)) : undefined,
  }))
  assert.equal(chain({ ...target, networkAccess: via('h2') }, many).length, 4)
  assert.throws(() => validate({ ...target, networkAccess: via('h0') }, many), /too_many_hops/)
  // shared (team) routes stay one hop
  assert.throws(
    () =>
      validate({ ...target, teamId: 'x' }, [
        { ...inner, teamId: 'x' },
        { ...edge, teamId: 'x' },
      ]),
    /chain/,
  )
  assert.throws(() => validate({ ...target, host: 'user@host' }, [b]), /invalid_server/)
})
test('two independently trusted hops, interactive MFA, SFTP test and no leaked credentials', async () => {
  const f = fixture({ mfa: true })
  try {
    assert.deepEqual(await f.routes.open(target, { test: true }), { ok: true })
    assert.equal(f.routes.active(), 0)
    assert(f.clients.every(c => c.ended))
    assert.equal(f.events.filter(e => e.type === 'trust').length, 2)
    assert(!JSON.stringify(f.events).includes('password-never-in-event'))
    await f.routes.open(target, { test: true })
    assert.equal(
      f.events.filter(e => e.type === 'trust').length,
      2,
      'trust is remembered only for the exact route identity',
    )
  } finally {
    f.cleanup()
  }
})
test('changed host keys and forwarding refusal fail closed and dispose every socket', async () => {
  const f = fixture()
  try {
    await f.routes.open(target, { test: true })
    f.rotate()
    await assert.rejects(f.routes.open(target), /hostkey_changed/)
    assert.equal(f.routes.active(), 0)
  } finally {
    f.cleanup()
  }
  const g = fixture({ denied: true })
  try {
    await assert.rejects(g.routes.open(target), /channel_refused/)
    assert(g.clients.every(c => c.ended))
    assert(!JSON.stringify(g.events).includes('raw secret'))
  } finally {
    g.cleanup()
  }
})
test('cancel a pending trust prompt; stale responses cannot resurrect a session', async () => {
  const f = fixture({ hold: true })
  try {
    const pending = f.routes.open(target, { attemptId: 'cancel-me' })
    while (!f.events.some(e => e.name === 'bastions:challenge')) await new Promise(r => setImmediate(r))
    const id = f.events.find(e => e.name === 'bastions:challenge')?.id
    f.routes.cancel('cancel-me')
    await assert.rejects(pending, /cancelled/)
    assert.throws(() => f.routes.respond(id, { accept: true }), /expired_challenge/)
    assert.equal(f.routes.active(), 0)
    assert(f.clients.every(c => c.ended))
  } finally {
    f.cleanup()
  }
})
test('a denied authorization opens no sockets; permission lease closes a live route and dependency lock cascades', async () => {
  const f = fixture({
    authorize: async () => {
      throw Error('access_denied')
    },
  })
  try {
    await assert.rejects(f.routes.open(target), /access_denied/)
    assert.equal(f.clients.length, 0)
  } finally {
    f.cleanup()
  }
  const g = fixture({ permissionTTL: 40 })
  try {
    const c = await openRoute(g.routes, target)
    await new Promise(r => setTimeout(r, 70))
    assert(c.ended)
    assert.equal(g.routes.active(), 0)
  } finally {
    g.cleanup()
  }
  const h = fixture()
  try {
    const c = await openRoute(h.routes, target)
    h.routes.closeDependency('b')
    assert(c.ended)
    assert.equal(h.routes.active(), 0)
  } finally {
    h.cleanup()
  }
})
test('cancel during asynchronous plan resolution never opens a socket', async () => {
  let finish = () => {}
  const f = fixture({ authorize: () => new Promise<void>(r => (finish = r)) })
  try {
    const pending = f.routes.open(target, { attemptId: 'pending' })
    f.routes.cancel('pending')
    finish()
    await assert.rejects(pending, /cancelled/)
    assert.equal(f.clients.length, 0)
  } finally {
    f.cleanup()
  }
})

test('a tab closed before metadata resolves cannot start a late route', async () => {
  const f = fixture()
  try {
    const ticket = f.routes.begin('t')
    f.routes.cancelPending('t')
    await assert.rejects(f.routes.open(target, { ticket }), /cancelled/)
    assert.equal(f.clients.length, 0)
    f.routes.finish(ticket)
  } finally {
    f.cleanup()
  }
})

test('SFTP failure and an expired prompt clean every route resource', async () => {
  const f = fixture({ sftpError: true })
  try {
    await assert.rejects(f.routes.open(target, { test: true }), /sftp_unavailable/)
    assert.equal(f.routes.active(), 0)
    assert(f.clients.every(c => c.ended))
  } finally {
    f.cleanup()
  }
  const g = fixture({ hold: true, promptTimeout: 15 })
  try {
    await assert.rejects(g.routes.open(target), /prompt_expired/)
    assert.equal(g.routes.active(), 0)
  } finally {
    g.cleanup()
  }
})
test('reset local trust requires an authorized exact endpoint confirmation', async () => {
  const f = fixture()
  try {
    await f.routes.open(target, { test: true })
    await assert.rejects(f.routes.forgetTrust(target, 'other.test'), /invalid_response/)
    await f.routes.forgetTrust(target, target.host)
    await f.routes.open(target, { test: true })
    assert.equal(f.events.filter(e => e.type === 'trust').length, 4)
  } finally {
    f.cleanup()
  }
})

test('a route through two bastions: each SSH session from this device, each hop trusted in place', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-route-hops-')),
    events: Sent[] = [],
    clients: FakeClient[] = [],
    channels: unknown[][] = []
  const edge: RouteServer = { id: 'e', name: 'Edge', host: 'edge.test', port: 22, user: 'edge' },
    inner: RouteServer = { ...b, networkAccess: { version: 1, mode: 'bastion', bastionId: 'e' } }
  class Client extends EventEmitter implements FakeClient {
    ended = false
    config: any
    constructor() {
      super()
      clients.push(this)
    }
    connect(config: any) {
      this.config = config
      setImmediate(() =>
        config.hostVerifier('ef'.repeat(32), (ok: boolean) =>
          ok ? this.emit('ready') : this.emit('error', Error('untrusted')),
        ),
      )
      return this
    }
    forwardOut(_h: string, _p: number, host: string, port: number, cb: (e: Error | undefined, c: PassThrough) => void) {
      channels.push([this.config.host, host, port])
      const ch = Object.assign(new PassThrough(), { from: this.config.host })
      setImmediate(() => cb(undefined, ch))
    }
    sftp(cb: (e: Error | undefined, sftp: { end(): void }) => void) {
      setImmediate(() => cb(undefined, { end() {} }))
    }
    end() {
      if (!this.ended) {
        this.ended = true
        this.emit('close')
      }
    }
    destroy() {
      this.end()
    }
  }
  const routes = createRoutes({
    Client,
    utils: { parseKey: () => ({}) },
    authorize: async () => {},
    resolve: async () => ({ target, hops: [edge, inner] }),
    credentials: async () => ({ password: 'x' }),
    send: (name: string, e: any) => {
      events.push({ name, ...e })
      if (name === 'bastions:challenge') setImmediate(() => routes.respond(e.id, { accept: true, responses: [] }))
    },
    storage,
    directory,
    networkTimeout: 1000,
  })
  try {
    const client = await openRoute(routes, target)
    assert.deepEqual(
      clients.map(c => c.config.host),
      ['edge.test', 'jump.test', 'private.test'],
    )
    assert.equal(clients[0].config.sock, undefined)
    assert.equal(clients[1].config.sock.from, 'edge.test')
    assert.equal(clients[2].config.sock.from, 'jump.test')
    assert.deepEqual(channels, [
      ['edge.test', 'jump.test', 22],
      ['jump.test', 'private.test', 22],
    ])
    assert.equal(events.filter(e => e.type === 'trust').length, 3)
    assert.deepEqual(
      client.routeDescription?.hops.map(h => h.id),
      ['e', 'b'],
    )
    assert.equal(client.routeDescription?.name, 'Edge → Bastion')
    assert(events.some(e => e.phase === 'connecting' && e.hop === 2 && e.hops === 2 && e.name === 'Bastion'))
    clients[0].end()
    assert(client.ended, 'losing the first hop closes the whole route')
    assert.equal(routes.active(), 0)
    await routes.open(target)
    assert.equal(events.filter(e => e.type === 'trust').length, 3, 'every hop stays trusted')
    await routes.forgetTrust(target, 'private.test')
    routes.closeAll()
    await routes.open(target)
    assert.equal(events.filter(e => e.type === 'trust').length, 6, 'forgetting trust covers every hop')
  } finally {
    routes.closeAll()
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

// One SSH session of a route: dials a server (directly, or through the channel of the previous hop), checks its host
// key against the trusted ones, and authenticates, asking the user when the server wants more (passphrase, code…).
import type { Duplex } from 'node:stream'
import { trustKey, type RouteServer } from './route-model'
import type { Answer, HopClient, Prompt, Role, RouteSession } from './route-session'
import type { TrustStore } from './trust-store'
import { fail, messageOf } from '@shared/errors'

/** the secrets of a server, cleared once its session is open */
export interface HopAuth {
  password?: string
  privateKey?: string | Buffer
  passphrase?: string
  agent?: string
  /** forward the agent to this server (asked for the target only, never a bastion on the way) */
  agentForward?: boolean
}

export interface DialDeps {
  Client: new () => HopClient
  utils: { parseKey(key: string | Buffer, passphrase?: string): unknown }
  credentials(record: RouteServer): Promise<HopAuth>
  ask(s: RouteSession, role: Role, type: string, data: Record<string, unknown>): Promise<Answer>
  progress(s: RouteSession, phase: string, role: Role | null, extra?: Record<string, unknown>): void
  stop(s: RouteSession, reason: string): void
  trust: TrustStore
  networkTimeout: number
}

/** the server to dial and where it sits in the route */
export interface Hop {
  record: RouteServer
  role: Role
  /** the channel of the previous hop; none for the first */
  sock?: Duplex
  previous: RouteServer | null
}

type AuthCallback = (method: false | string | { type: 'password'; username: string; password: string }) => void

/** where a server sits in the route, for the progress shown */
export function hopInfo(s: RouteSession, record: RouteServer): Record<string, unknown> {
  const i = (s.hops || []).indexOf(record)
  return i < 0 ? {} : { hop: i + 1, hops: s.hops?.length, name: record.name || record.host }
}

const tooManyPrompts = (prompts: Prompt[]): boolean =>
  prompts.length > 10 || prompts.some(p => typeof p.prompt !== 'string' || p.prompt.length > 2000)

const fingerprintOf = (fp: string): string => 'SHA256:' + Buffer.from(fp, 'hex').toString('base64').replace(/=+$/, '')

/** A key that needs its passphrase asks the user for it. */
async function checkKey(d: DialDeps, s: RouteSession, role: Role, auth: HopAuth): Promise<void> {
  if (!auth.privateKey) return
  let parsed = d.utils.parseKey(auth.privateKey, auth.passphrase)
  if (parsed instanceof Error && /encrypted|passphrase|decrypt/i.test(parsed.message)) {
    const prompts = [{ prompt: 'bastion.passphrase', echo: false }]
    const a = await d.ask(s, role, 'authentication', { instructions: 'bastion.passphrase', prompts })
    auth.passphrase = a.responses?.[0]
    parsed = d.utils.parseKey(auth.privateKey, auth.passphrase)
  }
  if (parsed instanceof Error) fail('bastion.invalid_key')
}

/** Opens the SSH session of one hop; resolves with its client once authenticated. */
export async function dial(d: DialDeps, s: RouteSession, hop: Hop): Promise<HopClient> {
  if (s.closed) fail('bastion.cancelled')
  s.role = hop.role
  s.current = hop.record
  d.progress(s, 'connecting', hop.role, hopInfo(s, hop.record))
  const auth = await d.credentials(hop.record)
  if (s.closed) fail('bastion.cancelled')
  try {
    await checkKey(d, s, hop.role, auth)
    return await new HopDial(d, s, hop, auth).connect()
  } finally {
    auth.password = ''
    auth.privateKey = ''
    auth.passphrase = ''
  }
}

class HopDial {
  private readonly client: HopClient
  private settled = false
  private timer?: NodeJS.Timeout
  private interactive = 0
  private readonly used = new Set<string>()
  private resolveDial: (client: HopClient) => void = () => {}
  private rejectDial: (e: Error) => void = () => {}

  constructor(
    private readonly d: DialDeps,
    private readonly s: RouteSession,
    private readonly hop: Hop,
    private readonly auth: HopAuth,
  ) {
    this.client = new d.Client()
    s.clients.push(this.client)
  }

  connect(): Promise<HopClient> {
    return new Promise((resolve, reject) => {
      this.resolveDial = resolve
      this.rejectDial = reject
      this.s.waiters.add(this.reject)
      this.listen()
      this.arm()
      this.client.connect(this.config())
    })
  }

  private config(): object {
    const { record } = this.hop
    const { password, privateKey, passphrase, agent } = this.auth
    const agentForward = !!agent && !!this.auth.agentForward && this.hop.role === 'target'
    return {
      ...{ authHandler: this.authHandler, host: record.host.replace(/^\[|\]$/g, ''), port: +record.port },
      ...{ username: record.user, sock: this.hop.sock, password, privateKey, passphrase, agent },
      ...{ agentForward, tryKeyboard: true, readyTimeout: 0, keepaliveInterval: 15000, keepaliveCountMax: 3 },
      ...{ hostHash: 'sha256', hostVerifier: this.hostVerifier },
    }
  }

  private readonly reject = (e: Error): void => {
    clearTimeout(this.timer)
    if (this.settled) return
    this.settled = true
    this.s.waiters.delete(this.reject)
    this.rejectDial(e)
  }

  /** the server must answer within the network timeout (questions to the user pause it) */
  private arm(): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.reject(new Error('bastion.timeout'))
      this.client.destroy()
    }, this.d.networkTimeout)
  }

  private async interact(type: string, data: Record<string, unknown>): Promise<Answer> {
    clearTimeout(this.timer)
    try {
      const result = await this.d.ask(this.s, this.hop.role, type, data)
      if (this.s.closed) fail('bastion.cancelled')
      this.arm()
      return result
    } catch (e) {
      this.reject(e instanceof Error ? e : new Error(messageOf(e)))
      this.client.destroy()
      throw e
    }
  }

  private listen(): void {
    const { client, s } = this
    client.on('error', e => {
      if (e.level === 'agent') return
      if (this.settled) return this.d.stop(s, 'bastion.connection_lost')
      const code = e.level === 'client-authentication' ? 'bastion.authentication_failed' : 'bastion.connection_failed'
      this.reject(new Error(code))
    })
    client.on('close', () => {
      clearTimeout(this.timer)
      if (!this.settled) this.reject(new Error('bastion.connection_closed'))
      if (!s.closed) this.d.stop(s, 'bastion.connection_lost')
    })
    client.on('ready', () => this.ready())
    // eslint-disable-next-line max-params -- ssh2's signature
    client.on('keyboard-interactive', (_name, instructions, _lang, prompts, finish) =>
      this.keyboard(instructions, prompts, finish),
    )
  }

  private ready(): void {
    clearTimeout(this.timer)
    if (this.s.closed) {
      this.client.destroy()
      return
    }
    this.settled = true
    this.s.waiters.delete(this.reject)
    this.d.progress(this.s, 'authenticated', this.hop.role, hopInfo(this.s, this.hop.record))
    this.resolveDial(this.client)
  }

  private keyboard(instructions: string, prompts: Prompt[], finish: (answers: string[]) => void): void {
    if (++this.interactive > 5 || tooManyPrompts(prompts)) {
      this.reject(new Error('bastion.authentication_failed'))
      this.client.destroy()
      return
    }
    const text = String(instructions || '').slice(0, 4000)
    const asked = prompts.map(p => ({ prompt: p.prompt, echo: !!p.echo }))
    this.interact('authentication', { instructions: text, prompts: asked })
      .then(a => {
        if (!Array.isArray(a.responses) || a.responses.length !== prompts.length) fail('bastion.invalid_response')
        finish(a.responses ?? [])
      })
      .catch(() => this.client.destroy())
  }

  /** the next method to try: none first, then each method the server accepts and that has a secret */
  private readonly authHandler = (methods: unknown, _partial: unknown, callback: AuthCallback): void => {
    if (this.s.closed) return callback(false)
    if (!this.used.has('none')) {
      this.used.add('none')
      return callback('none')
    }
    if (!Array.isArray(methods)) return callback(false)
    const next = this.nextMethod(methods as string[])
    if (next) {
      this.used.add(next)
      return callback(next)
    }
    if (methods.includes('password') && !this.used.has('manual-password')) return this.askPassword(callback)
    callback(false)
  }

  private nextMethod(methods: string[]): string | undefined {
    const candidates: [string, boolean, string][] = [
      ['publickey', !!this.auth.privateKey, 'publickey'],
      ['agent', !!this.auth.agent, 'publickey'],
      ['password', !!this.auth.password, 'password'],
      ['keyboard-interactive', true, 'keyboard-interactive'],
    ]
    const found = candidates.find(([method, available, serverMethod]) => {
      return available && methods.includes(serverMethod) && !this.used.has(method)
    })
    return found?.[0]
  }

  private askPassword(callback: AuthCallback): void {
    this.used.add('manual-password')
    const prompts = [{ prompt: 'bastion.password', echo: false }]
    this.interact('authentication', { instructions: 'bastion.password_note', prompts })
      .then(a => {
        const password = a.responses?.length === 1 ? a.responses[0] : undefined
        if (!this.s.closed && password !== undefined)
          callback({ type: 'password', username: this.hop.record.user, password })
        else callback(false)
      })
      .catch(() => {
        if (!this.s.closed) callback(false)
      })
  }

  private readonly hostVerifier = (fp: string, verify: (ok: boolean) => void): void => {
    const { role, record, previous } = this.hop
    const key = trustKey(role, record, previous)
    let known: string | undefined
    try {
      known = this.d.trust.known(key)
    } catch (e) {
      this.reject(e instanceof Error ? e : new Error(messageOf(e)))
      verify(false)
      return
    }
    if (known) {
      if (known !== fp) this.reject(new Error('bastion.hostkey_changed'))
      verify(known === fp)
      return
    }
    this.interact('trust', { fingerprint: fingerprintOf(fp) })
      .then(() => this.trustNew(key, fp, verify))
      .catch(() => verify(false))
  }

  private trustNew(key: string, fp: string, verify: (ok: boolean) => void): void {
    try {
      if (this.s.closed) fail('bastion.cancelled')
      this.d.trust.trust(key, fp)
      verify(true)
    } catch (e) {
      this.reject(e instanceof Error ? e : new Error(messageOf(e)))
      verify(false)
    }
  }
}

// SSH routing through bastions: every SSH session starts on this device, each hop reached through a channel of the
// previous one. Routes own their sockets, trust decisions and authorization leases; the caller supplies only
// authorized server records.
import crypto from 'node:crypto'
import type { Duplex } from 'node:stream'
import type { SecretStorage } from '../sealed-file'
import { dial, hopInfo, type DialDeps, type HopAuth } from './hop-dial'
import { chain, identity, trustKey, type RouteServer } from './route-model'
import { Challenges, type HopClient, type RouteSession, type Send } from './route-session'
import { TrustStore } from './trust-store'

/** resolve() gives { target, hops } (local routes) or { target, bastion } (one hop, shared routes) */
export interface RoutePlan {
  target: RouteServer
  hops?: RouteServer[]
  bastion?: RouteServer
}

export interface RouteDeps {
  Client: DialDeps['Client']
  utils: DialDeps['utils']
  /** checks the user may still use routes; throws otherwise */
  authorize(): Promise<void>
  resolve(target: RouteServer): Promise<RoutePlan | null | undefined>
  credentials(record: RouteServer): Promise<HopAuth>
  send: Send
  storage: SecretStorage
  directory: string
  onTrust?: () => void
  networkTimeout?: number
  promptTimeout?: number
  /** how long an authorization lasts before it is checked again */
  permissionTTL?: number
}

/** a connection about to start: closing its tab before the route opens cancels it */
export interface Ticket {
  serverId: string
  cancelled: boolean
}

export interface OpenOptions {
  /** a connection test: the route is closed once SFTP answers */
  test?: boolean
  attemptId?: string
  ticket?: Ticket | null
}

interface Plan {
  target: RouteServer
  hops: RouteServer[]
}

const fail = (code: string): never => {
  throw new Error(code)
}
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const unbracket = (host: string): string => host.replace(/^\[|\]$/g, '')
const sameRoute = (a: Plan, b: Plan): boolean =>
  identity(a.target) === identity(b.target) &&
  a.hops.length === b.hops.length &&
  a.hops.every((h, i) => identity(h) === identity(b.hops[i] as RouteServer))
/** what may be told to the window: route codes only, never the details of an error */
const publicCode = (e: unknown): string => {
  const m = messageOf(e)
  return m.startsWith('bastion.') || m === 'secure_storage_unavailable' ? m : 'bastion.access_denied'
}

export class Routes {
  private readonly requests = new Set<Ticket>()
  private readonly sessions = new Map<string, RouteSession>()
  private readonly challenges: Challenges
  private readonly trust: TrustStore
  private readonly dialDeps: DialDeps
  private readonly networkTimeout: number
  private readonly permissionTTL: number

  constructor(private readonly d: RouteDeps) {
    this.networkTimeout = d.networkTimeout ?? 15000
    this.permissionTTL = d.permissionTTL ?? 60000
    this.challenges = new Challenges(d.send, d.promptTimeout ?? 120000)
    this.trust = new TrustStore(d.storage, d.directory, d.onTrust)
    this.dialDeps = {
      ...{ Client: d.Client, utils: d.utils, credentials: d.credentials, trust: this.trust },
      networkTimeout: this.networkTimeout,
      ask: (s, role, type, data) => this.challenges.ask(s, role, type, data),
      progress: (s, phase, role, extra) => this.progress(s, phase, role, extra),
      stop: (s, reason) => this.stop(s, reason),
    }
  }

  private progress(s: RouteSession, phase: string, role: string | null, extra: Record<string, unknown> = {}): void {
    this.d.send('bastions:progress', { attemptId: s.id, serverId: s.target.id, phase, role, ...extra })
  }

  /** closes everything the session opened */
  private stop(s: RouteSession, reason = 'bastion.cancelled'): void {
    clearInterval(s.recheck)
    if (s.closed) return
    s.closed = true
    clearTimeout(s.permissionTimer)
    this.challenges.closeFor(s, reason)
    for (const reject of s.waiters) reject(new Error(reason))
    s.waiters.clear()
    for (const client of [...s.clients].reverse()) {
      try {
        client.end()
        client.destroy()
      } catch {
        // already closed
      }
    }
    for (const ch of s.channels) ch.destroy()
    this.sessions.delete(s.id)
    this.progress(s, reason === 'bastion.cancelled' ? 'cancelled' : 'closed', null, { code: reason })
  }

  /** direct: a connection test may open a draft without bastion (zero hops); real connections never do */
  private async freshPlan(target: RouteServer, direct = false): Promise<Plan> {
    await this.d.authorize()
    const plan = await this.d.resolve(target)
    const given = plan?.hops || (plan?.bastion ? [plan.bastion] : [])
    if (!plan?.target || (!given.length && !direct)) fail('bastion.missing')
    const resolved = plan as RoutePlan
    const hops = chain(resolved.target, given)
    if (!hops.length && !direct) fail('bastion.missing')
    return { target: resolved.target, hops }
  }

  /** A channel from an authenticated hop to the next server of the route */
  private tunnel(s: RouteSession, gateway: HopClient, next: RouteServer): Promise<Duplex> {
    return new Promise((ok, no) => {
      const reject = (e: Error): void => {
        clearTimeout(timer)
        no(e)
      }
      const timer = setTimeout(() => {
        s.waiters.delete(reject)
        no(new Error('bastion.timeout'))
      }, this.networkTimeout)
      s.waiters.add(reject)
      gateway.forwardOut('127.0.0.1', 0, unbracket(next.host), +next.port, (e, ch) => {
        clearTimeout(timer)
        s.waiters.delete(reject)
        if (e) return no(new Error('bastion.channel_refused'))
        if (s.closed) {
          ch.destroy()
          return no(new Error('bastion.cancelled'))
        }
        s.channels.push(ch)
        ok(ch)
      })
    })
  }

  /** the authorization is checked again before its lease ends; a changed or denied route closes */
  private lease(s: RouteSession, target: RouteServer, test: boolean): void {
    const renew = (): void => {
      clearTimeout(s.permissionTimer)
      s.permissionTimer = setTimeout(() => this.stop(s, 'bastion.authorization_expired'), this.permissionTTL)
    }
    const refresh = async (): Promise<void> => {
      if (s.closed || s.rechecking) return
      s.rechecking = true
      try {
        const fresh = await this.freshPlan(target, test)
        if (s.closed) return
        if (!sameRoute(fresh, s as Plan)) fail('bastion.route_changed')
        renew()
      } catch {
        this.stop(s, 'bastion.access_denied')
      } finally {
        s.rechecking = false
      }
    }
    renew()
    s.recheck = setInterval(() => void refresh(), Math.max(1000, Math.floor(this.permissionTTL / 2)))
    s.recheck.unref?.()
  }

  /** each hop is reached through a channel of the previous one; resolves with the target's client */
  private async walk(s: RouteSession, hops: RouteServer[]): Promise<HopClient> {
    let channel: Duplex | undefined
    for (let i = 0; i < hops.length; i++) {
      const hop = hops[i] as RouteServer
      const gateway = await dial(this.dialDeps, s, {
        record: hop,
        role: 'bastion',
        sock: channel,
        previous: hops[i - 1] || null,
      })
      if (s.closed) fail('bastion.cancelled')
      this.progress(s, 'opening_channel', 'bastion', hopInfo(s, hop))
      channel = await this.tunnel(s, gateway, hops[i + 1] || s.target)
    }
    return dial(this.dialDeps, s, { record: s.target, role: 'target', sock: channel, previous: hops.at(-1) ?? null })
  }

  /** a connection test ends once SFTP answers */
  private async checkSftp(s: RouteSession, client: HopClient): Promise<void> {
    this.progress(s, 'checking_sftp', 'target')
    await new Promise<void>((ok, no) => {
      const reject = (e: Error): void => {
        clearTimeout(timer)
        no(e)
      }
      const timer = setTimeout(() => no(new Error('bastion.sftp_unavailable')), this.networkTimeout)
      s.waiters.add(reject)
      client.sftp((e, ftp) => {
        clearTimeout(timer)
        s.waiters.delete(reject)
        ftp?.end()
        if (s.closed) no(new Error('bastion.cancelled'))
        else if (e) no(new Error('bastion.sftp_unavailable'))
        else ok()
      })
    })
    this.progress(s, 'ready', 'target')
    this.stop(s, 'bastion.test_complete')
  }

  private describe(s: RouteSession, client: HopClient, hops: RouteServer[]): HopClient {
    const names = hops.map(h => h.name || h.host).join(' → ')
    client.routeAttemptId = s.id
    client.connectMs = Date.now() - s.started
    client.routeDescription = {
      bastionId: hops.at(-1)?.id,
      name: names,
      hops: hops.map(h => ({ id: h.id, name: h.name })),
    }
    s.ready = true
    this.progress(s, 'ready', 'target', { bastionName: names })
    return client
  }

  /** Registered before asynchronous resolution: cancellation and revocation also cover pending authentication. */
  private register(target: RouteServer, attemptId: unknown, ticket: Ticket | null | undefined): RouteSession {
    if (ticket?.cancelled) fail('bastion.cancelled')
    const id = attemptId || crypto.randomUUID()
    if (typeof id !== 'string' || id.length > 128 || this.sessions.has(id)) fail('bastion.invalid_attempt')
    const s: RouteSession = {
      ...{ id: id as string, target, started: Date.now() },
      ...{ clients: [], channels: [], waiters: new Set(), closed: false },
    }
    this.sessions.set(s.id, s)
    return s
  }

  /** Opens a route to the target; a test resolves with { ok: true } once SFTP answers. */
  async open(
    target: RouteServer,
    { test = false, attemptId, ticket }: OpenOptions = {},
  ): Promise<HopClient | { ok: true }> {
    const s = this.register(target, attemptId, ticket)
    this.progress(s, 'validating', null)
    try {
      const plan = await this.freshPlan(target, test)
      if (s.closed) fail('bastion.cancelled')
      Object.assign(s, { target: plan.target, hops: plan.hops })
      // The permission lease also bounds a pending prompt. Refresh is independent of user interaction.
      this.lease(s, target, test)
      const client = await this.walk(s, plan.hops)
      if (!test) return this.describe(s, client, plan.hops)
      await this.checkSftp(s, client)
      return { ok: true }
    } catch (e) {
      const code = publicCode(e)
      this.progress(s, 'failed', s.role || null, { code })
      this.stop(s, code)
      // eslint-disable-next-line preserve-caught-error -- the cause may hold secrets: only the route code leaves
      throw new Error(code)
    }
  }

  begin(serverId: string): Ticket {
    const ticket = { serverId, cancelled: false }
    this.requests.add(ticket)
    return ticket
  }

  finish(ticket: unknown): void {
    this.requests.delete(ticket as Ticket)
  }

  /** forgets the host keys of every hop of the route; confirmation: the target's host, typed by the user */
  async forgetTrust(target: RouteServer, confirmation: unknown): Promise<void> {
    const plan = await this.freshPlan(target)
    if (confirmation !== plan.target.host) fail('bastion.invalid_response')
    const keys = plan.hops.map((h, i) => trustKey('bastion', h, plan.hops[i - 1] || null))
    keys.push(trustKey('target', plan.target, plan.hops.at(-1) ?? null))
    this.trust.forget(keys)
    for (const session of this.sessions.values())
      if (session.target.id === target.id) this.stop(session, 'bastion.route_changed')
  }

  /** a tab closed while its route was opening */
  cancelPending(serverId: string): void {
    for (const ticket of this.requests) if (ticket.serverId === serverId) ticket.cancelled = true
    for (const s of this.sessions.values()) if (s.target.id === serverId && !s.ready) this.stop(s)
  }

  respond(id: string, value: unknown): void {
    this.challenges.respond(id, value)
  }

  cancel(id: string): void {
    const s = this.sessions.get(id)
    if (s) this.stop(s)
  }

  closeAll(): void {
    for (const ticket of this.requests) ticket.cancelled = true
    for (const s of this.sessions.values()) this.stop(s, 'bastion.access_denied')
  }

  /** closes the routes going through a server (or the servers of a vault) */
  closeDependency(id: string | null | undefined, vaultId?: string): void {
    const uses = (r: RouteServer | undefined): boolean => !!r && (r.id === id || (!!vaultId && r.vaultId === vaultId))
    for (const s of this.sessions.values())
      if ([s.target, ...(s.hops || [])].some(uses)) this.stop(s, 'bastion.access_denied')
  }

  active(): number {
    return this.sessions.size
  }
}

export const createRoutes = (deps: RouteDeps): Routes => new Routes(deps)

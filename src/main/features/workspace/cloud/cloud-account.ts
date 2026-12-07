// The Cyberdog account (a Supabase Auth session with an e-mail second factor) and what it gives access to: teams,
// their shared servers, assets and invitations. Not in the Mac App Store edition (build/mas/stubs/cloud-account.ts).
import crypto from 'node:crypto'
import path from 'node:path'
import { readSealed, requireSecure, writeSealed, type SecretStorage } from '../sealed-file'
import { ACTIONS, ERRORS, parseInvite, VALUE_ACTIONS } from './cloud-errors'
import { authCall, gatewayCall, type AuthData, type CloudConfig, type CloudHttp, type FetchLike } from './cloud-http'
import { LocalCredentials, type Endpoint, type LocalSecrets } from './local-credentials'
import { cachedPreview, credentialsOf, EMPTY_CATALOG } from './cloud-input'
import type { AccountState, Catalog, CloudServer, Pending, Session } from './cloud-types'

export { parseInvite } from './cloud-errors'
export type * from './cloud-types'

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const ignore = (): void => {}

export interface CloudDeps {
  config: CloudConfig
  fetch: FetchLike
  safeStorage: SecretStorage
  directory: string
  onChange?: (state: AccountState) => void
}

export class CloudAccount {
  private session: Session | null = null
  private pending: Pending | null = null
  /** the session is saved once its second factor is passed */
  private persist = true
  private initialized: Promise<void> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private lastError: string | null = null
  private preview: CloudServer[] = []
  private catalog: Catalog = EMPTY_CATALOG()
  private readonly files: { session: string; preview: string }
  private readonly http: CloudHttp
  private readonly credentials: LocalCredentials
  private readonly configured: boolean
  private readonly onChange: (state: AccountState) => void
  readonly available: boolean = true

  constructor(private readonly d: CloudDeps) {
    this.files = {
      session: path.join(d.directory, 'account-session.bin'),
      preview: path.join(d.directory, 'cloud-server-names.bin'),
    }
    this.http = { config: d.config, fetch: d.fetch }
    const userId = (): string | undefined => this.session?.userId
    this.credentials = new LocalCredentials(d.safeStorage, path.join(d.directory, 'team-credentials.bin'), userId)
    this.configured = !!(d.config?.supabaseUrl && d.config?.supabaseAnonKey)
    this.onChange = d.onChange ?? ignore
  }

  // ---- state ----
  state(): AccountState {
    const p = this.pending
    return {
      ...{ configured: this.configured, signedIn: !!this.session && !p },
      pending: p ? { kind: p.kind, email: p.email, sent: !!p.sent } : null,
      ...{ email: this.session?.email || null, userId: this.session?.userId || null, error: this.lastError },
      ...this.catalog,
    }
  }

  private emit(): AccountState {
    this.onChange(this.state())
    return this.state()
  }

  private write(file: string, value: unknown): void {
    writeSealed(this.d.safeStorage, file, value)
  }

  private previewOwner(): string | null {
    return this.session ? crypto.createHash('sha256').update(this.session.userId).digest('hex') : null
  }

  /** forgets the session and what it showed */
  private drop(): void {
    this.session = null
    this.pending = null
    this.persist = true
    this.catalog = EMPTY_CATALOG()
    this.preview = []
    this.write(this.files.preview, null)
    this.write(this.files.session, null)
  }

  /** one change of the account at a time */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work)
    this.queue = next.catch(ignore)
    return next
  }

  // ---- session ----
  private storeSession(data: AuthData): void {
    const { access_token: access, refresh_token: refresh, user } = data
    if (typeof access !== 'string' || typeof refresh !== 'string' || typeof user?.id !== 'string')
      throw new Error('network')
    const expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000
    const email = String(user.email || '').toLowerCase()
    this.session = { accessToken: access, refreshToken: refresh, expiresAt, userId: user.id, email }
    if (this.persist) this.write(this.files.session, this.session)
  }

  private async token(force = false): Promise<string> {
    const session = this.session
    if (!session) throw new Error('auth_required')
    if (!force && session.expiresAt - 60000 > Date.now()) return session.accessToken
    try {
      this.storeSession(
        await authCall(this.http, 'token?grant_type=refresh_token', { refresh_token: session.refreshToken }),
      )
    } catch (e) {
      if (messageOf(e) === 'auth_required') {
        this.drop()
        this.emit()
      }
      throw e
    }
    return (this.session as Session).accessToken
  }

  private async bearer(force: boolean): Promise<string> {
    try {
      return await this.token(force)
    } catch (e) {
      const m = messageOf(e)
      this.lastError = m === 'network' || m === 'rate_limited' ? m : 'auth_required'
      throw e
    }
  }

  /** a refused call: the error the window is told */
  private refused(data: Record<string, unknown>): Error {
    const code = typeof data.error === 'string' && ERRORS.has(data.error) ? data.error : 'network'
    this.lastError = code
    if (code === 'auth_required') {
      this.drop()
      this.emit()
    }
    // The password was right but this session has not passed the e-mail code yet.
    if (code === 'mfa_required' && this.session && !this.pending)
      this.pending = { kind: 'login', email: this.session.email, sent: false }
    return new Error(code)
  }

  /** a call to the gateway; an expired token is refreshed once */
  private async request(action: string, payload: unknown = {}): Promise<{ value?: unknown }> {
    if (!this.configured) throw new Error('unconfigured')
    for (let attempt = 0; attempt < 2; attempt++) {
      const bearer = await this.bearer(attempt > 0)
      let r: Awaited<ReturnType<typeof gatewayCall>>
      try {
        r = await gatewayCall(this.http, bearer, { action, payload })
      } catch {
        this.lastError = 'network'
        throw new Error('network')
      }
      if (r.status === 401 && attempt === 0) continue
      if (!r.ok) throw this.refused(r.data)
      this.lastError = null
      return r.data
    }
    throw new Error('network')
  }

  private async refreshNow(): Promise<AccountState> {
    if (!this.session) return this.emit()
    try {
      await this.request('status')
      this.catalog = (await this.request('list')).value as Catalog
      this.preview = []
      const servers = this.catalog.servers.map(({ id, name, teamId }) => ({ id, name, teamId }))
      this.write(this.files.preview, { owner: this.previewOwner(), servers })
      return this.emit()
    } catch (e) {
      this.emit()
      throw e
    }
  }

  /** the second factor passed: the session is saved */
  private trusted(): void {
    this.pending = null
    this.persist = true
    this.write(this.files.session, this.session)
    this.catalog = EMPTY_CATALOG()
  }

  /** a session that has not passed its second factor gets an e-mail code */
  private async secondFactor(): Promise<void> {
    this.pending = null
    const status = (await this.request('mfa_status')).value as { verified?: boolean } | null
    if (status?.verified) {
      this.trusted()
      await this.refreshNow().catch(ignore)
      return
    }
    const pending: Pending = { kind: 'login', email: this.session?.email ?? '', sent: false }
    this.pending = pending
    try {
      await this.request('mfa_send')
    } catch (e) {
      if (messageOf(e) !== 'rate_limited') throw e
    }
    pending.sent = true
  }

  private async start(): Promise<void> {
    try {
      const saved = readSealed<Session>(this.d.safeStorage, this.files.session)
      const valid = saved && typeof saved.userId === 'string' && typeof saved.refreshToken === 'string'
      this.session = valid ? saved : null
      try {
        this.preview = cachedPreview(readSealed(this.d.safeStorage, this.files.preview), this.previewOwner())
      } catch {
        // no preview
      }
      await this.refreshNow().catch(ignore)
      if (this.pending && !this.pending.sent) await this.secondFactor().catch(ignore)
    } finally {
      this.emit()
    }
  }

  async init(): Promise<AccountState> {
    this.initialized ??= this.start().catch(ignore)
    await this.initialized
    return this.state()
  }

  private ready(): void {
    if (!this.configured) throw new Error('unconfigured')
  }

  // ---- signing in ----
  signIn(value: unknown): Promise<AccountState> {
    return this.exclusive(async () => {
      this.ready()
      requireSecure(this.d.safeStorage)
      const input = credentialsOf(value)
      this.lastError = null
      this.pending = null
      let data: AuthData
      try {
        data = await authCall(this.http, 'token?grant_type=password', input)
      } catch (e) {
        // The mailbox was never verified: continue the sign-up verification instead of failing.
        if (messageOf(e) === 'email_not_confirmed') return this.resumeSignUp(input.email)
        throw e
      }
      // Until the e-mail code is accepted the session lives in memory only and the gateway refuses it.
      this.persist = false
      this.storeSession(data)
      this.catalog = EMPTY_CATALOG()
      await this.secondFactor()
      return this.emit()
    })
  }

  private async resumeSignUp(email: string): Promise<AccountState> {
    const pending: Pending = { kind: 'signup', email, sent: false }
    this.pending = pending
    await authCall(this.http, 'resend', { type: 'signup', email })
      .then(() => (pending.sent = true))
      .catch(ignore)
    return this.emit()
  }

  signUp(value: unknown): Promise<AccountState> {
    return this.exclusive(async () => {
      this.ready()
      requireSecure(this.d.safeStorage)
      const input = credentialsOf(value)
      this.lastError = null
      this.pending = null
      const data = await authCall(this.http, 'signup', input)
      // The project must require e-mail confirmation. A session here means it does not: refuse it (fail closed).
      if (data.access_token || data.session) throw new Error('unknown')
      this.pending = { kind: 'signup', email: input.email, sent: true }
      return this.emit()
    })
  }

  private pendingOrFail(): Pending {
    this.ready()
    if (!this.pending) throw new Error('unknown')
    return this.pending
  }

  verifyCode(value: unknown): Promise<AccountState> {
    return this.exclusive(async () => {
      const pending = this.pendingOrFail()
      const code = String((value as { code?: unknown } | null)?.code || '').trim()
      if (!/^\d{6}$/.test(code)) throw new Error('otp_invalid')
      this.lastError = null
      if (pending.kind === 'signup') {
        this.persist = true
        const data = await authCall(this.http, 'verify', { type: 'signup', email: pending.email, token: code })
        this.pending = null
        this.storeSession(data)
        this.catalog = EMPTY_CATALOG()
        // The sign-up code proves the mailbox: the gateway accepts it as this session's second factor.
        await this.secondFactor()
        return this.emit()
      }
      await this.request('mfa_verify', { code })
      this.trusted()
      await this.refreshNow().catch(ignore)
      return this.emit()
    })
  }

  resendCode(): Promise<AccountState> {
    return this.exclusive(async () => {
      const pending = this.pendingOrFail()
      this.lastError = null
      if (pending.kind === 'signup') {
        await authCall(this.http, 'resend', { type: 'signup', email: pending.email })
        pending.sent = true
        return this.emit()
      }
      const status = (await this.request('mfa_send')).value as { verified?: boolean } | null
      if (!status?.verified) pending.sent = true
      else {
        this.trusted()
        await this.refreshNow().catch(ignore)
      }
      return this.emit()
    })
  }

  private async logout(): Promise<void> {
    if (this.session) await authCall(this.http, 'logout', {}, this.session.accessToken).catch(ignore)
  }

  cancelPending(): Promise<AccountState> {
    return this.exclusive(async () => {
      const login = this.pending?.kind === 'login'
      if (login) await this.logout()
      if (login || !this.session) this.drop()
      this.pending = null
      this.lastError = null
      return this.emit()
    })
  }

  signOut(): Promise<AccountState> {
    return this.exclusive(async () => {
      await this.logout()
      this.drop()
      this.lastError = null
      return this.emit()
    })
  }

  /** Deletes the account and its data on the server, then forgets the session and synced credentials locally. */
  deleteAccount(): Promise<AccountState> {
    return this.exclusive(async () => {
      if (!this.session) throw new Error('auth_required')
      await this.request('delete_account', { confirm: true })
      this.drop()
      this.credentials.clear()
      this.lastError = null
      return this.emit()
    })
  }

  refresh(): Promise<AccountState> {
    return this.exclusive(() => this.refreshNow())
  }

  // ---- teams and what they share ----
  action(action: string, payload: unknown): Promise<unknown> {
    return this.exclusive(async () => {
      if (!ACTIONS.has(action)) throw new Error('unknown_action')
      const token = (payload as { token?: unknown } | null)?.token
      const body = action === 'invite_link_accept' ? { token: parseInvite(token) } : payload
      const { value } = await this.request(action, body)
      if (VALUE_ACTIONS.has(action)) return value
      await this.refreshNow()
      return this.state()
    })
  }

  private listed(id: string): CloudServer {
    const s = this.catalog.servers.find(x => x.id === id)
    if (!s) throw new Error('access_denied')
    return s
  }

  getServer(id: string): Promise<CloudServer & LocalSecrets> {
    return this.exclusive(async () => {
      const s = this.listed(id)
      const { value } = await this.request('server_get', { id, teamId: s.teamId, routeVersion: 1 })
      return this.credentials.merge(value as CloudServer)
    })
  }

  getRoute(id: string): Promise<{ target: CloudServer; bastion: CloudServer }> {
    return this.exclusive(async () => {
      const s = this.listed(id)
      const plan = (await this.request('route_get', { id, teamId: s.teamId })).value as {
        target: CloudServer
        bastion: CloudServer
      }
      return { target: this.credentials.merge(plan.target), bastion: this.credentials.merge(plan.bastion) }
    })
  }

  /** the route of a server being edited: its bastion from the team, its target as typed */
  async getRouteForDraft(draft: CloudServer): Promise<{ target: CloudServer; bastion: CloudServer }> {
    const bastionId = (draft.networkAccess as { bastionId: string }).bastionId
    const bastion = await this.getServer(bastionId)
    if (bastion.teamId !== draft.teamId) throw new Error('bastion.scope')
    let target = draft
    if (this.catalog.servers.some(s => s.id === draft.id)) {
      const source = await this.getServer(draft.id)
      if (['host', 'port', 'user'].every(k => String(source[k]) === String(draft[k]))) target = { ...source, ...draft }
    }
    return { target, bastion }
  }

  saveCredentials(s: Endpoint, patch: LocalSecrets): void {
    if (!this.session) throw new Error('auth_required')
    this.credentials.save(s, patch)
  }

  readonly localAuth = (s: Endpoint): ReturnType<LocalCredentials['localAuth']> => this.credentials.localAuth(s)
  readonly localKey = (s: Endpoint): string | undefined => this.credentials.localKey(s)
  readonly hasPassword = (s: Endpoint): boolean => this.credentials.hasPassword(s)

  previews(): CloudServer[] {
    return this.preview.map(s => ({ ...s }))
  }

  saveAsset(data: object): Promise<unknown> {
    return this.saveThenRefresh('asset_save', data)
  }

  saveServer(data: object): Promise<{ serverId?: string }> {
    return this.saveThenRefresh('server_save', data) as Promise<{ serverId?: string }>
  }

  private saveThenRefresh(action: string, data: object): Promise<unknown> {
    return this.exclusive(async () => {
      const { value } = await this.request(action, data)
      await this.refreshNow()
      return value
    })
  }

  getAsset(id: string): Promise<unknown> {
    return this.exclusive(async () => {
      const a = this.catalog.assets?.find(x => x.id === id)
      if (!a) throw new Error('access_denied')
      return (await this.request('asset_get', { id, teamId: a.teamId })).value
    })
  }
}

export const createCloudAccount = (deps: CloudDeps): CloudAccount => new CloudAccount(deps)

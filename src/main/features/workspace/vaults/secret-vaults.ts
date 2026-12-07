// Secret vaults: connectors to the user's vaults and the servers pinned from their items. Connectors and pins are
// saved encrypted; tokens stay in memory unless the user asks to remember them; secrets are read again on every
// connection and never saved. Not in the Mac App Store edition (build/mas/stubs/secret-vaults.ts).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { requireSecure, writeSealed, type SecretStorage } from '../sealed-file'
import { builtinProviders } from './builtin-vaults'
import { createEnterpriseAdapters, validate as validateEnterprise, type EnterpriseAdapters } from './enterprise-vaults'
import { cliExecutable, runCLI, type RunCLI } from './vault-cli'
import { invocation } from './vault-command'
import { httpJSON, type VaultFetch } from './vault-http'
import { PROVIDERS, REFERENCE_FIELDS, type Connector, type Pin, type Provider, type VaultItem } from './vault-types'
import {
  endpoint,
  fail,
  normalize,
  ref,
  segments,
  text,
  type Mapping,
  type Values,
  type VaultSecret,
} from './vault-values'

export { cliExecutable } from './vault-cli'
export { endpoint, fieldsOf, normalize, segments } from './vault-values'
export type { Connector, Pin, VaultItem } from './vault-types'

export interface VaultDeps {
  directory: string
  safeStorage: SecretStorage
  fetch: VaultFetch
  /** checks the user may use vaults; throws otherwise */
  authorize(): Promise<void>
  run?: RunCLI
  platform?: NodeJS.Platform
}

interface State {
  connectors: Connector[]
  pins: Pin[]
}

/** what the window sees of a connector: never its token */
export type PublicConnector = Omit<Connector, 'savedToken'> & { hasSavedToken: boolean; locked: boolean }

/** a pinned server as listed with the others */
export type PinView = Pin & { vaultName: string; vaultProvider: string; canEditServers: false }

/** providers that work without a token given to the app (their tool or the system signs in) */
const TOKENLESS = ['onepassword', 'aws', 'keeper', 'rdm']
const REMEMBERED = ['hashicorp', 'manageengine', 'devolutions']
const MAPPED: (keyof VaultSecret)[] = ['host', 'user', 'port', 'password', 'privateKey', 'passphrase']
/** what a token is valid for: changing any of these forgets it */
const SCOPE: string[] = ['provider', 'url', 'namespace', 'applicationKey', 'orgName', 'azureVault', 'account']
SCOPE.push('awsProfile', 'cliProfile', 'dataSourceId')
const scopeOf = (c: Connector | null | undefined): string =>
  JSON.stringify(SCOPE.map(key => (c as Record<string, unknown> | null | undefined)?.[key] || ''))

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))
/** the fields the window may see; a token never is one */
const VISIBLE = ['id', 'name', 'provider', 'url', 'mount', 'prefix', 'mapping', ...REFERENCE_FIELDS]
const safeConnector = (c: Connector, locked: boolean): PublicConnector => {
  const visible = Object.fromEntries(VISIBLE.map(key => [key, (c as Record<string, unknown>)[key]]))
  return { ...(visible as Omit<Connector, 'savedToken'>), hasSavedToken: !!c.savedToken, locked }
}

export class SecretVaults {
  readonly available: boolean = true
  private state: State | null = null
  private readonly file: string
  private readonly credentials = new Map<string, string>()
  private readonly locked = new Set<string>()
  /** bumped when a connector's access changes: a read that started before fails */
  private readonly generations = new Map<string, number>()
  private readonly adapters: EnterpriseAdapters
  private readonly builtin: Record<string, Provider>
  private readonly platform: NodeJS.Platform
  private readonly run: RunCLI

  constructor(private readonly d: VaultDeps) {
    this.file = path.join(d.directory, 'secret-vaults.bin')
    this.platform = d.platform ?? process.platform
    this.run = d.run ?? runCLI
    const credential = (c: Connector): string => this.credential(c)
    const json = (c: Connector, args: string[]): Promise<Values> => this.json(c, args)
    this.adapters = createEnterpriseAdapters({
      httpJSON: (url, options) => httpJSON(d.fetch, url, options),
      ...{ command: json, normalize, credential, platform: this.platform },
    })
    this.builtin = builtinProviders({ fetch: d.fetch, credential, json, command: (c, args) => this.command(c, args) })
  }

  // ---- saved state ----
  private invalidate(id: string): void {
    this.generations.set(id, (this.generations.get(id) || 0) + 1)
  }

  private load(): State {
    if (this.state) return this.state
    if (!fs.existsSync(this.file)) return (this.state = { connectors: [], pins: [] })
    requireSecure(this.d.safeStorage, 'vault.storage')
    try {
      const data = JSON.parse(this.d.safeStorage.decryptString(fs.readFileSync(this.file))) as State
      if (!Array.isArray(data.connectors) || !Array.isArray(data.pins)) fail('storage')
      return (this.state = data)
    } catch {
      return fail('storage')
    }
  }

  /** saves the next state; nothing changes when it cannot be saved */
  private commit(next: State): void {
    const previous = this.state
    this.state = next
    try {
      writeSealed(this.d.safeStorage, this.file, next, 'vault.storage')
    } catch (e) {
      this.state = previous
      throw e
    }
  }

  private connector(id: string): Connector {
    return this.load().connectors.find(c => c.id === id) ?? fail('missing')
  }

  private credential(c: Connector): string {
    if (this.locked.has(c.id)) fail('locked')
    return this.credentials.get(c.id) || c.savedToken || ''
  }

  private isLocked(c: Connector): boolean {
    return this.locked.has(c.id) || (!TOKENLESS.includes(c.provider) && !this.credential(c))
  }

  private view(c: Connector): PublicConnector {
    return safeConnector(c, this.isLocked(c))
  }

  pins(): PinView[] {
    return this.load().pins.map(p => {
      const c = this.connector(p.vaultId)
      return { ...p, vaultName: c.name, vaultProvider: c.provider, canEditServers: false }
    })
  }

  list(): PublicConnector[] {
    return this.load().connectors.map(c => this.view(c))
  }

  // ---- reading ----
  private command(c: Connector, args: string[]): Promise<string> {
    const call = invocation({ credential: x => this.credential(x), platform: this.platform }, c, args)
    return this.run(cliExecutable(c.provider, c.cliPath), call.args, call.env)
  }

  private async json(c: Connector, args: string[]): Promise<Values> {
    try {
      return JSON.parse(await this.command(c, args)) as Values
    } catch (e) {
      if (messageOf(e).startsWith('vault.')) throw e
      return fail('response')
    }
  }

  private provider(c: Connector): Provider {
    if (this.adapters.has(c.provider)) return this.adapters
    return this.builtin[c.provider] ?? this.builtin.bitwarden ?? fail('invalid')
  }

  /** an item's reference (Keeper uids may start with "-") */
  private itemReference(c: Connector, value: unknown): string {
    if (c.provider === 'keeper' && typeof value === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(value)) return value
    return ref(value)
  }

  /** reads an item; fails if the connector was locked or changed meanwhile */
  private async read(c: Connector, itemId: string): Promise<VaultSecret> {
    const generation = this.generations.get(c.id) || 0
    this.itemReference(c, itemId)
    const result = await this.provider(c).read(c, itemId)
    if ((this.generations.get(c.id) || 0) !== generation) fail('locked')
    this.credential(c)
    return result
  }

  // ---- connectors ----
  private checkProvider(input: Values, c: Connector): void {
    if (this.adapters.has(c.provider)) {
      validateEnterprise(input, c, this.platform)
      if (['keeper', 'rdm'].includes(c.provider)) cliExecutable(c.provider, c.cliPath)
    } else if (c.provider === 'hashicorp') {
      c.url = endpoint(input.url)
      c.mount = (input.mount as string) || 'secret'
      c.prefix = text(input.prefix).replace(/^\/+|\/+$/g, '')
      segments(c.mount)
      segments(c.prefix, true)
    } else if (c.provider === 'azure') {
      c.azureVault = c.azureVault?.toLowerCase()
      if (!/^[a-zA-Z][a-zA-Z0-9-]{1,22}[a-zA-Z0-9]$/.test(c.azureVault || '')) fail('invalid')
    } else {
      if (c.provider === 'aws') {
        if (!/^[a-z]{2}(?:-[a-z]+)+-\d$/.test(c.region || '')) fail('invalid')
        c.prefix = text(input.prefix, 256)
      }
      cliExecutable(c.provider, c.cliPath)
    }
  }

  /** a connector from the form, its references checked */
  private connectorOf(input: Values, old: Connector | null): Connector {
    const provider = String(input.provider)
    const c: Connector = { id: old?.id || crypto.randomUUID(), provider, name: text(input.name, 120).trim() }
    if (!c.name || (this.load().connectors.length >= 30 && !old)) fail('invalid')
    for (const key of REFERENCE_FIELDS) if (input[key]) c[key] = ref(text(input[key]))
    const mapping = (input.mapping ?? {}) as Values
    c.mapping = {} as Mapping
    for (const key of MAPPED) if (mapping[key]) c.mapping[key] = ref(text(mapping[key], 120))
    this.checkProvider(input, c)
    return c
  }

  async saveConnector(input: Values): Promise<PublicConnector> {
    await this.d.authorize()
    const state = this.load()
    const old = this.replaced(input)
    const c = this.connectorOf(input, old)
    const sameScope = !!old && scopeOf(old) === scopeOf(c)
    const token = text(input.token, 16384).trim()
    if (REMEMBERED.includes(c.provider) && input.rememberToken)
      c.savedToken = token || (sameScope ? old?.savedToken : undefined)
    const connectors = old ? state.connectors.map(x => (x.id === c.id ? c : x)) : [...state.connectors, c]
    this.commit({ ...state, connectors })
    this.invalidate(c.id)
    if (!sameScope) this.credentials.delete(c.id)
    if (token) this.unlocked(c.id, token)
    return this.view(c)
  }

  /** the connector a form replaces (none for a new one); its provider cannot change */
  private replaced(input: Values): Connector | null {
    if (!PROVIDERS.includes(String(input.provider))) fail('invalid')
    const old = input.id ? this.connector(String(input.id)) : null
    if (old && old.provider !== input.provider) fail('invalid')
    return old
  }

  private unlocked(id: string, token: string): void {
    this.credentials.set(id, token)
    this.locked.delete(id)
  }

  async unlock(id: string, token: unknown): Promise<PublicConnector> {
    await this.d.authorize()
    const c = this.connector(id)
    this.invalidate(id)
    if (token) this.credentials.set(id, ref(text(token, 16384).trim()))
    this.locked.delete(id)
    return this.view(c)
  }

  lock(id: string): void {
    this.connector(id)
    this.invalidate(id)
    this.credentials.delete(id)
    this.locked.add(id)
  }

  lockAll(): void {
    this.credentials.clear()
    for (const c of this.load().connectors) {
      this.invalidate(c.id)
      this.locked.add(c.id)
    }
  }

  async remove(id: string): Promise<void> {
    await this.d.authorize()
    this.connector(id)
    const state = this.load()
    const next = {
      connectors: state.connectors.filter(c => c.id !== id),
      pins: state.pins.filter(p => p.vaultId !== id),
    }
    this.commit({ ...state, ...next })
    this.invalidate(id)
    this.credentials.delete(id)
    this.locked.delete(id)
  }

  async browse(id: string): Promise<VaultItem[]> {
    await this.d.authorize()
    const c = this.connector(id)
    return this.provider(c).browse(c)
  }

  /** what an item holds, without its secrets */
  async preview(
    id: string,
    itemId: string,
  ): Promise<
    Omit<VaultSecret, 'password' | 'privateKey' | 'passphrase'> & {
      hasPassword: boolean
      hasPrivateKey: boolean
    }
  > {
    await this.d.authorize()
    const value = await this.read(this.connector(id), itemId)
    const { host, user, port } = value
    return { host, user, port, hasPassword: !!value.password, hasPrivateKey: !!value.privateKey }
  }

  // ---- pinned servers ----
  async pin(input: Values): Promise<string> {
    await this.d.authorize()
    const c = this.connector(String(input.vaultId))
    const itemId = this.itemReference(c, input.itemId)
    // Validate existence/access, but only persist metadata and a stable secret reference.
    await this.read(c, itemId)
    const p = pinOf(input, c, itemId)
    const state = this.load()
    const existing = input.id
      ? state.pins.find(x => x.id === input.id && x.vaultId === c.id)
      : state.pins.find(x => x.vaultId === c.id && x.itemId === itemId)
    if (input.id && !existing) fail('missing')
    if (existing) keepFrom(existing, p)
    this.invalidate(c.id)
    const pins = existing ? state.pins.map(x => (x.id === existing.id ? p : x)) : [...state.pins, p]
    this.commit({ ...state, pins })
    return p.id
  }

  unpin(id: string): void {
    const state = this.load()
    const pin = state.pins.find(p => p.id === id)
    if (pin) this.invalidate(pin.vaultId)
    this.commit({ ...state, pins: state.pins.filter(p => p.id !== id) })
  }

  /** the host key accepted for a pinned server */
  fingerprint(id: string, fp: string): void {
    const state = this.load()
    if (!state.pins.some(p => p.id === id)) fail('missing')
    this.commit({ ...state, pins: state.pins.map(p => (p.id === id ? { ...p, fp } : p)) })
  }

  /** a pinned server with its secrets, read now from its vault */
  async resolve(
    id: string,
  ): Promise<Pin & { vaultPassword: string; vaultPrivateKey: string; vaultPassphrase: string }> {
    await this.d.authorize()
    const p = this.load().pins.find(x => x.id === id) ?? fail('missing')
    const value = await this.read(this.connector(p.vaultId), p.itemId)
    if (!value.password && !value.privateKey) fail('no_secret')
    return { ...p, vaultPassword: value.password, vaultPrivateKey: value.privateKey, vaultPassphrase: value.passphrase }
  }
}

/** an edited pin keeps its id, and its trusted host key while it still points to the same server */
function keepFrom(existing: Pin, p: Pin): void {
  p.id = existing.id
  const same = existing.host === p.host && existing.port === p.port && existing.user === p.user
  if (same && existing.itemId === p.itemId) p.fp = existing.fp
}

/** a pin from the form, checked */
function pinOf(input: Values, c: Connector, itemId: string): Pin {
  const host = text(input.host, 255).trim()
  const user = text(input.user, 128).trim()
  const port = Number(input.port || 22)
  const name = text(input.name, 120).trim()
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  const badHost = !host || /[\s\x00-\x1f]/.test(host)
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  const badUser = !user || /[\x00-\x1f]/.test(user)
  if (!name || badHost || badUser || !Number.isInteger(port) || port < 1 || port > 65535) fail('invalid')
  return { id: 'vault-' + crypto.randomUUID(), vaultId: c.id, itemId, name, host, user, port }
}

export const createVaults = (deps: VaultDeps): SecretVaults => new SecretVaults(deps)

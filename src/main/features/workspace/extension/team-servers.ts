// Servers that do not live in the local configuration: shared with a team, or pinned from a vault. Saving a server
// with a team moves it there; saving a shared one without a team brings a local copy back.
import crypto from 'node:crypto'
import { access, bastionOf, endpoint, type NetworkAccess } from '../bastions/route-model'
import type { CloudServer } from '../cloud/cloud-account'
import type { LocalSecrets } from '../cloud/local-credentials'
import type { AuthInput, PreparedAuth, ServerAuth } from '../server-auth'
import type { Workspace, WsServer } from './workspace-state'

type Draft = Record<string, unknown> & { id?: string; copyFrom?: string; teamId?: string }

/** where a saved server comes from */
interface Source {
  existing?: CloudServer
  remote?: CloudServer
  source: Record<string, unknown>
}

/** what every saved server gets from the form */
interface Prepared {
  auth: PreparedAuth
  networkAccess: NetworkAccess
  base: Record<string, unknown>
}

const trimmed = (v: unknown): string | undefined => (typeof v === 'string' ? v.trim() : undefined)
const same = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  ['host', 'port', 'user'].every(k => String(a[k]) === String(b[k]))
/** whether the server's secret is shared with its team: as the form says, else as it was */
const syncWanted = (d: Draft, existing: CloudServer | undefined): boolean =>
  d.syncCredentials === undefined ? !!existing?.hasSyncedCredential : d.syncCredentials === true

/** whether the team must save the server again */
function metadataChanged(base: Record<string, unknown>, teamId: string | undefined, existing?: CloudServer): boolean {
  if (!existing || teamId !== existing.teamId) return true
  return Object.keys(base).some(k => JSON.stringify(base[k] || null) !== JSON.stringify(existing[k] || null))
}

const NO_SECRET: LocalSecrets = { authMode: null, pass: null, key: null, keyData: null }

export class TeamServers {
  constructor(
    private readonly w: Workspace,
    private readonly serverAuth: ServerAuth,
  ) {}

  private async sourceOf(d: Draft): Promise<Source> {
    const { w } = this
    if (w.vaultPins().some(s => s.id === d.id || s.id === d.copyFrom)) throw new Error('vault.managed')
    const existing = w.shared(d.id)
    const remote = existing || w.shared(d.copyFrom)
    const source = remote ? await w.cloud.getServer(remote.id) : w.local(d.id || d.copyFrom) || {}
    return { existing, remote, source }
  }

  private prepare(d: Draft, source: Record<string, unknown>): Prepared {
    const sameEndpoint = !source.id || same(source, d)
    const options = this.w.d.serverOptions(d, source)
    const auth = this.serverAuth.prepare(
      d as AuthInput,
      sameEndpoint ? source : { authMode: source.authMode as string },
    )
    const networkAccess = access(d.networkAccess === undefined ? source.networkAccess : d.networkAccess)
    const base = {
      ...options,
      ...{ authMode: auth.mode, networkAccess, name: trimmed(d.name) || trimmed(d.host), host: trimmed(d.host) },
      ...{ port: +String(d.port) || 22, user: trimmed(d.user), group: d.group || null },
    }
    return { auth, networkAccess, base }
  }

  async save(d: Draft): Promise<unknown[]> {
    const from = await this.sourceOf(d)
    const prepared = this.prepare(d, from.source)
    if (!d.teamId && from.remote) return this.bringBack(d, from.existing, prepared)
    return this.share(d, from, prepared)
  }

  /** a shared server saved without a team becomes local again (a copy, then the shared one is deleted) */
  private async bringBack(
    d: Draft,
    existing: CloudServer | undefined,
    { auth, networkAccess, base }: Prepared,
  ): Promise<unknown[]> {
    const { w } = this
    if (networkAccess.mode !== 'direct') throw new Error('bastion.scope')
    const group = w.d.groups.some(g => g.id === d.group) ? (d.group as string) : undefined
    const local = { ...base, ...auth.local, id: crypto.randomUUID(), group } as unknown as WsServer
    w.d.servers = [...w.d.servers, local]
    w.d.persist()
    if (!existing) return w.d.list()
    try {
      await w.cloud.action('server_delete', { id: existing.id, teamId: existing.teamId })
    } catch {
      w.d.send('servers:changed', w.d.list())
      throw new Error(w.d.t('space.local_copy_kept'))
    }
    return w.d.list()
  }

  /** a server saved with a team: its metadata, and its secret when the user chose to share it */
  private async share(d: Draft, { existing, source }: Source, prepared: Prepared): Promise<unknown[]> {
    const { w } = this
    const { auth, networkAccess, base } = prepared
    const teamId = d.teamId || existing?.teamId
    if (!existing) this.checkMovable(d)
    if (networkAccess.mode === 'bastion') endpoint({ ...base, port: +String(d.port) } as WsServer)
    const sync = syncWanted(d, existing) && !!auth.credential
    // Preserve a local encrypted copy before removing a synchronized credential.
    if (!sync && existing) w.cloud.saveCredentials({ ...source, ...base, id: existing.id, teamId }, { ...auth.local })
    const target = await this.saveShared({ base, teamId, existing, sync, auth })
    if (sync || !existing) w.cloud.saveCredentials(target, sync ? NO_SECRET : { ...auth.local })
    if (!existing) this.dropLocal(d.id)
    return w.d.list()
  }

  /** a local server moving to a team must not be the bastion of a local one */
  private checkMovable(d: Draft): void {
    if (d.id && this.w.d.servers.some(s => bastionOf(s.networkAccess) === d.id)) throw new Error('bastion.in_use')
  }

  /** the local server a shared one replaces */
  private dropLocal(id: string | undefined): void {
    if (!id) return
    this.w.d.servers = this.w.d.servers.filter(s => s.id !== id)
    this.w.d.persist()
  }

  /** saves the shared server when anything changed; -> the server as the team now lists it */
  private async saveShared(p: {
    base: Record<string, unknown>
    teamId: string | undefined
    existing: CloudServer | undefined
    sync: boolean
    auth: PreparedAuth
  }): Promise<CloudServer> {
    const { base, teamId, existing, sync, auth } = p
    let target = existing
    if (metadataChanged(base, teamId, existing) || sync || existing?.hasSyncedCredential) {
      const credentials = sync && auth.credential ? { credentials: auth.credential } : {}
      const result = await this.w.cloud.saveServer({
        ...base,
        teamId,
        id: existing?.id,
        syncCredentials: sync,
        ...credentials,
      })
      target = this.w.shared(existing?.id || result.serverId)
    }
    if (!target) throw new Error('server_not_found')
    return target
  }

  /** the servers of the teams and the vaults, as the window lists them */
  list(): unknown[] {
    const { cloud } = this.w
    const shared = this.w.cloudServers.map(s => ({
      ...s,
      ...cloud.localAuth(s),
      hasPass: s.authMode !== 'key' && (s.hasSyncedCredential || cloud.hasPassword(s) || false),
      key: s.hasSyncedCredential ? undefined : cloud.localKey(s),
    }))
    const loading = cloud.previews().map(s => ({ ...s, loading: true }))
    return [...shared, ...loading, ...this.w.vaultPins()]
  }

  owns(id: string): boolean {
    return [...this.w.cloudServers, ...this.w.vaultPins()].some(s => s.id === id)
  }

  handlesServerData(d: Draft): boolean {
    return !!d.teamId || [d.id, d.copyFrom].some(id => !!id && this.owns(id))
  }

  async remove(id: string, beforeDeleteServer: (id: string) => void): Promise<unknown[]> {
    const { w } = this
    beforeDeleteServer(id)
    if (w.vaultPins().some(s => s.id === id)) {
      w.vaults.unpin(id)
      w.endConnections(c => c.server?.id === id)
      w.vaultChanged()
      return w.d.list()
    }
    const remote = w.shared(id)
    if (!remote) throw new Error('access_denied')
    await w.cloud.action('server_delete', { id, teamId: remote.teamId })
    return w.d.list()
  }

  /** only the group of a shared server is the user's to change here */
  async update(s: WsServer, patch: { group?: string | null }): Promise<unknown[]> {
    if (s.vaultId) throw new Error('vault.managed')
    if (!('group' in patch)) throw new Error('team_metadata_managed_remotely')
    const { id, teamId, name, host, port, user, networkAccess } = s
    const options = this.w.d.serverOptions(s)
    await this.w.cloud.saveServer({
      id,
      teamId,
      name,
      host,
      port,
      user,
      networkAccess,
      ...options,
      group: patch.group || null,
    })
    return this.w.d.list()
  }

  resolve(id: string): Promise<unknown> {
    if (this.w.cloudServers.some(s => s.id === id)) return this.w.cloud.getServer(id)
    return Promise.resolve(this.w.vaultPins().find(s => s.id === id))
  }

  async connectionAuth(s: WsServer): Promise<object | null> {
    if (!s.vaultId) return this.serverAuth.connection(s as Parameters<ServerAuth['connection']>[0])
    const resolved = await this.w.vaults.resolve(s.id)
    return {
      ...{
        password: resolved.vaultPassword,
        privateKey: resolved.vaultPrivateKey,
        passphrase: resolved.vaultPassphrase,
      },
      ...{ error: 'vault.ssh_failed', keyError: 'vault.key_invalid' },
    }
  }

  /** a pinned server only remembers its host key; a shared one keeps its local secrets */
  saveCredentials(s: WsServer, patch: LocalSecrets): void {
    if (!s.vaultId) return this.w.cloud.saveCredentials(s, patch)
    if (Object.keys(patch).some(k => k !== 'fp')) throw new Error('vault.managed')
    if (patch.fp) this.w.vaults.fingerprint(s.id, patch.fp)
  }
}

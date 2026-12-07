// What the parts of the workspace extension share: the core's configuration and connections they are given, the
// account, the vaults, and what the account last listed (shared servers and assets).
import type { Group, QuickAction, SavedPath } from '@shared/servers/types'
import type { AccountChannel } from '../account-channel'
import type { HopAuth } from '../bastions/hop-dial'
import type { RouteServer } from '../bastions/route-model'
import type { AccountState, CloudAccount, CloudAsset, CloudServer } from '../cloud/cloud-account'
import type { FetchResponse } from '../cloud/cloud-http'
import type { SecretStorage } from '../sealed-file'
import type { PinView, SecretVaults } from '../vaults/secret-vaults'
import type { VaultResponse } from '../vaults/vault-http'

/** a server as the extension handles it (saved, shared, pinned, or a draft) */
export type WsServer = RouteServer & {
  id: string
  name: string
  authMode?: string | null
  group?: string | null
  key?: string | null
  [field: string]: unknown
}

/** an open connection (or one being opened), which the extension may close */
export interface Conn {
  client?: { end(): unknown }
  server?: { id?: string; teamId?: string; vaultId?: string; host?: unknown; port?: unknown; user?: unknown }
}

/** what the extension gets from the core */
export interface ExtensionDeps {
  /** the configuration lists, replaced as a whole, then saved */
  servers: WsServer[]
  persist(): void
  groups: Group[]
  saveGroups(): void
  actions: QuickAction[]
  persistActions(): void
  savedPaths: SavedPath[]
  writePaths(): void
  accountIPC: AccountChannel
  send(channel: string, ...args: unknown[]): void
  conns: { values(): Iterable<Conn> }
  /** vault connections still authenticating */
  pendingVaultClients: Iterable<Conn>
  /** every server, as the window lists them */
  list(): unknown[]
  t(key: string): string
  serverOptions(value: Record<string, unknown>, fallback?: Record<string, unknown>): object
  readPrivateKey(file: string): { text: string }
  keyPassphrase?(id: string): string | undefined
  ssh: { Client: unknown; utils: unknown }
  credentials(server: WsServer): Promise<HopAuth>
  allGroups(): unknown[]
  allActions(): unknown[]
  allPaths(): unknown[]
  /** the platform: where secrets are kept and how the network is reached */
  host: ExtensionHost
}

export interface ExtensionHost {
  userData: string
  safeStorage: SecretStorage
  /** both the account's and the vaults' requests */
  fetch(url: string, init: RequestInit): Promise<FetchResponse & VaultResponse>
  /** called once when the app quits */
  onQuit(close: () => void): void
  /** replace the account (given what it reports its lists to) and the vaults: tests */
  cloud?(onChange: (state: AccountState) => void): CloudAccount
  vaults?: SecretVaults
}

export class Workspace {
  /** the servers the teams share, as the account last listed them */
  cloudServers: CloudServer[] = []
  sharedAssets: CloudAsset[] = []
  /** the user's own preferences for shared groups (collapsed, favorite) */
  readonly groupPrefs = new Map<string, { collapsed?: boolean; favorite?: boolean }>()

  constructor(
    readonly d: ExtensionDeps,
    readonly cloud: CloudAccount,
    readonly vaults: SecretVaults,
  ) {}

  /** the servers pinned from vaults; none when the vaults cannot be read */
  vaultPins(): PinView[] {
    try {
      return this.vaults.pins()
    } catch {
      return []
    }
  }

  local(id: unknown): WsServer | undefined {
    return this.d.servers.find(s => s.id === id)
  }

  shared(id: unknown): CloudServer | undefined {
    return this.cloudServers.find(s => s.id === id)
  }

  /** closes the open connections that match */
  endConnections(match: (c: Conn) => boolean, extra: Iterable<Conn> = []): void {
    for (const c of [...this.d.conns.values(), ...extra]) if (match(c)) c.client?.end()
  }

  /** the window lists the servers again (and the vaults) */
  vaultChanged(): void {
    this.d.send('servers:changed', this.d.list())
    this.d.send('vaults:changed')
  }
}

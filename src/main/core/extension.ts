// The workspace extension (accounts, teams, secret vaults, bastions): servers and assets that do not live in the
// local configuration. The core asks it first for anything it owns.
import type {
  AssetDraft,
  Group,
  GroupPatch,
  PublicServer,
  QuickAction,
  SavedPath,
  ServerDraft,
  ServerPatch,
  StoredServer,
} from '@shared/servers/types'
import type { SshClient } from './connections'

export type AssetKind = 'groups' | 'actions' | 'paths'

/** Credentials resolved for a connection (from a vault or a team), wiped once connected. */
export interface ConnectionAuth {
  password?: string
  privateKey?: string | Buffer
  passphrase?: string
  error?: string
  keyError?: string
}

export interface ConnectOptions {
  ticket?: unknown
}

export interface WorkspaceExtension {
  init(): unknown
  refresh(): Promise<unknown>
  servers(): StoredServer[]
  groups(): Group[]
  actions(): QuickAction[]
  paths(): SavedPath[]
  owns(id: string): boolean
  resolveServer(id: string): Promise<StoredServer>
  openConnection(server: StoredServer, options: ConnectOptions): Promise<SshClient>
  connectionAuth(server: StoredServer): Promise<ConnectionAuth | null | undefined>
  saveCredentials(server: StoredServer, values: { fp: string }): unknown
  handlesServerData(draft: ServerDraft): boolean
  saveServer(draft: ServerDraft): Promise<PublicServer[]> | PublicServer[]
  validateServer?(draft: ServerDraft): Promise<StoredServer['networkAccess'] | undefined>
  beforeDeleteServer?(id: string): Promise<void> | void
  removeServer(id: string): Promise<PublicServer[]> | PublicServer[]
  updateServer(server: StoredServer, patch: ServerPatch): Promise<PublicServer[]> | PublicServer[]
  routeAsset(kind: AssetKind, draft: AssetDraft): Promise<boolean>
  finishAssetMove(draft: AssetDraft): Promise<void>
  updateGroup(id: string, patch: GroupPatch): boolean
  deleteAsset(kind: AssetKind, id: string): Promise<boolean>
  prepareExport?(data: unknown): unknown
  bundleOptions?(data: unknown): unknown
  readBundleOptions?(): unknown
  finalizeImport?: unknown
  beginConnection?(serverId: string): unknown
  endConnection?(ticket: unknown): void
  resolveAction(script: Record<string, unknown>, server: StoredServer | undefined): Promise<string>
}

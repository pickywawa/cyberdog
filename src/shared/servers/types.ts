// Servers, groups, saved paths and quick actions as the interface sees them (never a secret).

export type ServerType =
  'ssh' | 'ftp' | 's3' | 'azure' | 'azurefiles' | 'webdav' | 'smb' | 'dropbox' | 'onedrive' | 'gdrive' | 'local'

export type AuthMode = 'password' | 'key'
export type ProxyType = 'none' | 'http' | 'socks5'

/** How a server is reached: directly, or through a bastion route (workspace extension). */
export interface NetworkAccess {
  mode: 'direct' | 'bastion' | string
  [key: string]: unknown
}

/** Fields shared by the stored server and its public view. */
export interface ServerFields {
  id: string
  type?: ServerType
  name: string
  host: string
  port: number
  user?: string
  url?: string
  region?: string
  bucket?: string
  preset?: string
  virtualHost?: boolean
  security?: string
  insecureTls?: boolean
  proxyType?: ProxyType
  proxyHost?: string
  proxyPort?: number | ''
  proxyUser?: string
  authMethod?: string
  domain?: string
  profile?: string
  azureAuth?: 'key' | 'entra'
  tenant?: string
  clientId?: string
  key?: string
  website?: string
  tags?: string[]
  downloadDir?: string
  group?: string
  favorite?: boolean
  teamId?: string
  teamRole?: string
  canEditServers?: boolean
  personal?: boolean
  networkAccess?: NetworkAccess
  vaultId?: string
  vaultName?: string
  vaultProvider?: string
  itemId?: string
}

/** A server as saved in <config>/servers/<id>.json: secrets are encrypted with the OS keychain. */
export interface StoredServer extends ServerFields {
  authMode?: AuthMode
  pass?: string
  token?: string
  proxyPass?: string
  keyData?: string
  hasPass?: boolean
  hasStoredKey?: boolean
  hasSyncedCredential?: boolean
  fp?: string
  order?: number
  loading?: boolean
}

/** What the interface receives: flags instead of secrets. */
export interface PublicServer extends ServerFields {
  authMode: AuthMode
  hasPass: boolean
  hasToken: boolean
  hasProxyPass: boolean
  hasSyncedCredential: boolean
  hasStoredKey: boolean
  loading: boolean
  favorite: boolean
}

/** The server form's payload: the public fields plus what the user typed. */
export interface ServerDraft extends Partial<Omit<ServerFields, 'port' | 'proxyPort'>> {
  port?: number | string
  proxyPort?: number | string
  authMode?: AuthMode
  pass?: string
  token?: string
  clearToken?: boolean
  proxyPass?: string
  resetAuth?: boolean
  copyFrom?: string
  syncCredentials?: boolean
  [key: string]: unknown
}

export interface ServerPatch {
  favorite?: boolean
  group?: string | null
}

export interface Group {
  id: string
  name: string
  collapsed?: boolean
  favorite?: boolean
  teamId?: string
  [key: string]: unknown
}

export interface GroupPatch {
  collapsed?: boolean
  favorite?: boolean
}

/** A folder saved for quick access; without serverId it applies to every server. */
export interface SavedPath {
  id: string
  name: string
  path: string
  serverId?: string
  server?: { host: string; port: number; user?: string }
  teamId?: string
  [key: string]: unknown
}

export interface QuickAction {
  id: string
  name: string
  script: string
  /** for one server only */
  serverId?: string
  /** shared through a team (or the personal space) */
  teamId?: string
  /** a shared action the user may change */
  canEditServers?: boolean
  [key: string]: unknown
}

export interface AssetDraft {
  id?: string
  name?: string
  /** null moves a shared asset out of its team; left out, it stays where it is */
  teamId?: string | null
  [key: string]: unknown
}

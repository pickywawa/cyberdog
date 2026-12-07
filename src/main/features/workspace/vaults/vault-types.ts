// A vault connector as it is saved (encrypted), and what the window may see of it.
import type { Mapping, Values, VaultSecret } from './vault-values'

export const ENTERPRISE_PROVIDERS = ['teampass', 'keeper', 'manageengine', 'devolutions', 'rdm']
export const PROVIDERS = ['onepassword', 'bitwarden', 'hashicorp', 'aws', 'azure', ...ENTERPRISE_PROVIDERS]

/** the reference fields a connector may set, each checked by ref() */
export const REFERENCE_FIELDS = [
  'namespace',
  'vault',
  'account',
  'search',
  'cliPath',
  'awsProfile',
  'region',
  'azureVault',
  'folderIds',
  'orgName',
  'applicationKey',
  'remoteVaultId',
  'cliProfile',
  'dataSourceId',
] as const

export type ReferenceField = (typeof REFERENCE_FIELDS)[number]

export type Connector = {
  id: string
  provider: string
  name: string
  url?: string
  mount?: string
  prefix?: string
  mapping?: Mapping
  /** a token kept encrypted when the user asked to remember it */
  savedToken?: string
} & Partial<Record<ReferenceField, string>>

/** an item listed by a vault */
export interface VaultItem {
  id: string
  name: string
}

/** a server pinned from a vault item: only metadata and a stable reference are saved, never the secret */
export interface Pin {
  id: string
  vaultId: string
  itemId: string
  name: string
  host: string
  user: string
  port: number
  /** the host key fingerprint accepted */
  fp?: string
}

/** what the providers need from the vaults */
export interface ProviderDeps {
  httpJSON(url: string, options?: RequestInit): Promise<Values>
  /** a command-line tool's JSON answer */
  command(c: Connector, args: string[]): Promise<unknown>
  normalize(values: Values, mapping?: Mapping): VaultSecret
  /** the token of a connector; throws when it is locked */
  credential(c: Connector): string
  platform: NodeJS.Platform
}

/** a vault provider: lists its items, reads one */
export interface Provider {
  browse(c: Connector): Promise<VaultItem[]>
  read(c: Connector, id: string): Promise<VaultSecret>
}

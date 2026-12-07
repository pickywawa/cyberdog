// Accounts, teams, secret vaults, bastions, tunnels and imports from other clients. These features are implemented
// in plain JavaScript modules for now; their payloads stay open until those modules are converted.
import type { Group, PublicServer } from '../servers/types'

export type Payload = Record<string, unknown>

export interface AccountState {
  signedIn: boolean
  email?: string
  [field: string]: unknown
}

export type TunnelType = 'local' | 'remote' | 'dynamic'

/** a port forwarding of an SSH server: -L (local), -R (remote) or -D (dynamic, SOCKS5) */
export interface TunnelDef {
  id: string
  serverId: string
  type: TunnelType
  name: string
  bindHost: string
  /** 0: a free port chosen when it starts */
  bindPort: number
  destHost?: string
  destPort?: number
  /** started when the server opens */
  auto: boolean
}

export type TunnelDraft = Omit<TunnelDef, 'id' | 'bindPort' | 'destPort'> & {
  id?: string
  bindPort: string | number
  destPort?: string | number
}

export interface TunnelStatus {
  id: string
  serverId: string
  state: 'starting' | 'active' | 'error' | 'stopped'
  error: string | null
  connections: number
  boundPort: number | null
}

export interface TunnelList {
  defs: TunnelDef[]
  states: TunnelStatus[]
  /** the tunnel just saved */
  id?: string
}

export interface ImportSource {
  id: string
  name: string
  [field: string]: unknown
}

/** a server of a file to import, as the preview lists it */
export interface ImportItem {
  i: number
  name: string
  type: string
  host: string
  port?: number
  user?: string
  group?: string
  status: 'new' | 'existing'
  existingName?: string
  via?: string[]
  keyDropped?: boolean
  pw?: 'ok' | 'none' | 'external' | 'locked' | 'legacy' | 'master' | 'wrong'
}

export interface ImportPreview {
  id: string
  label: string
  file: string
  token: string
  items: ImportItem[]
  locked?: string | boolean
  master?: boolean
}

export interface ImportResult {
  servers: PublicServer[]
  groups: Group[]
  added: number
  updated: number
  passwords: number
  bastions?: number
  failed: Array<{ name: string; error: string }>
}

/** a secret vault the user connected; the interface narrows `provider` to the providers it knows */
export interface VaultConnectorInfo<Provider extends string = string> {
  id: string
  provider: Provider
  name: string
  locked?: boolean
  hasSavedToken?: boolean
  mapping?: Record<string, string>
  [field: string]: unknown
}

/** an entry of a vault, before it is pinned as a server */
export interface VaultItem {
  id: string
  name?: string
}

/** a question of a bastion while connecting: trust its key, or answer its prompts */
export interface BastionChallenge {
  id: string
  type: 'trust' | 'prompt' | string
  role: string
  endpoint: string
  fingerprint?: string
  instructions?: string
  prompts?: Array<{ prompt: string; echo?: boolean }>
  [field: string]: unknown
}

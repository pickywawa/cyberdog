// Accounts, teams, secret vaults, bastions, tunnels and imports from other clients. These features are implemented
// in plain JavaScript modules for now; their payloads stay open until those modules are converted.

export type Payload = Record<string, unknown>

export interface AccountState {
  signedIn: boolean
  email?: string
  [field: string]: unknown
}

export interface TunnelView {
  id: string
  serverId: string
  type: string
  state?: string
  [field: string]: unknown
}

export interface ImportSource {
  id: string
  name: string
  [field: string]: unknown
}

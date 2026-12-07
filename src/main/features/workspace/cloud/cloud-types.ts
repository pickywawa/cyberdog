// The data of the Cyberdog account, as the main process keeps it.

export interface Session {
  accessToken: string
  refreshToken: string
  /** ms since the epoch */
  expiresAt: number
  userId: string
  email: string
}

/** a sign-up or a sign-in waiting for its e-mail code */
export interface Pending {
  kind: 'signup' | 'login'
  email: string
  sent: boolean
}

export interface Team {
  id: string
  role?: string
  [field: string]: unknown
}

/** a server shared by a team */
export interface CloudServer {
  id: string
  teamId: string
  name: string
  host?: string
  port?: number | string
  user?: string
  networkAccess?: unknown
  hasSyncedCredential?: boolean
  [field: string]: unknown
}

/** a group, action or path shared by a team */
export interface CloudAsset {
  id: string
  teamId: string
  kind: 'groups' | 'actions' | 'paths'
  name?: string
  [field: string]: unknown
}

/** what the gateway lists for the account */
export interface Catalog {
  teams: Team[]
  servers: CloudServer[]
  invitations: unknown[]
  assets?: CloudAsset[]
  personalSpaceId?: string
  [field: string]: unknown
}

export interface AccountState extends Catalog {
  configured: boolean
  signedIn: boolean
  pending: Pending | null
  email: string | null
  userId: string | null
  error: string | null
}

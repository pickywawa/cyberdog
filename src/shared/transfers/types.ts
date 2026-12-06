// The transfer queue and synchronized folders.

export type TransferState = 'queued' | 'running' | 'paused' | 'done' | 'error' | 'cancelled' | 'interrupted'
export type TransferDirection = 'upload' | 'download' | 'copy' | 'sync'
export type TransferPriority = 'high' | 'normal' | 'low'

export interface TransferView {
  id: string
  connId: string
  direction: TransferDirection
  name: string
  state: TransferState
  done: number
  total: number
  started: number
  created: number
  elapsed: number
  scanned: boolean
  serverIds: string[]
  priority: number
  order: number
  speed: number
  remaining: number | null
  resumable: boolean
  skipped: number
  error?: string
  current?: string
  /** a download on this computer: what "Show in Finder" opens */
  local?: string
  /** a file already exists at the target: the user is asked what to do */
  asking?: boolean
  /** when it first started and when it ended (ms) */
  firstStart?: number
  finished?: number
}

export type ConflictAction = 'overwrite' | 'newer' | 'size' | 'resume' | 'rename' | 'skip' | 'cancel'

export interface ConflictSide {
  size?: number
  mtime?: number
}

/** a file (or folder) of the transfer already exists at the target */
export interface ConflictQuestion {
  id: string
  /** the transfer asking */
  job: string
  direction: TransferDirection
  name: string
  /** the path at the target */
  path: string
  source: ConflictSide
  target: ConflictSide
  directory?: boolean
  /** the partial target can be completed */
  canResume?: boolean
}

export interface ConflictAnswer {
  action: ConflictAction
  all?: boolean
}

export interface TransferOptions {
  /** add to the queue without starting it */
  hold?: boolean
}

export interface SyncPairDraft {
  id?: string
  serverId: string
  local: string
  remote: string
  deleteRemote?: boolean
  excludes?: string
  watch?: boolean
}

export type SyncState = 'idle' | 'stopped' | 'watching' | 'syncing' | 'error'

export interface SyncPairView extends SyncPairDraft {
  id: string
  state: SyncState
  error?: string
  /** deletions held back until the user reviews them */
  pendingDeletes: number
  conflicts: number
  /** ms since the epoch of the last synchronization */
  lastSync?: number
  lastCount?: number
  created?: number
}

export interface PaneComparison {
  serverId: string
  remote: string
  localConn: string
  localPath: string
}

/** A difference found by a comparison: what would be sent, deleted or is in conflict. */
export type SyncKind = 'add' | 'modify' | 'delete' | 'conflict'

/** a file or folder as it is on one side */
export interface SyncSide {
  dir?: boolean
  size?: number
  mtime?: number
}

/** A difference found by a comparison: what would be sent, deleted or is in conflict. */
export interface SyncChange {
  rel: string
  kind: SyncKind
  dir?: boolean
  checked: boolean
  reason?: string
  localChanged?: boolean
  local?: SyncSide
  remote?: SyncSide
}

export interface SyncComparison {
  /** what sync:apply runs the chosen differences of */
  token: string
  /** the saved pair, or null for a comparison of the two panes */
  id: string | null
  local: string
  remote: string
  items: SyncChange[]
  /** files already the same on both sides */
  same: number
  remoteMissing: boolean
}

export interface SyncResult {
  ok: boolean
  sent: number
  deleted: number
}

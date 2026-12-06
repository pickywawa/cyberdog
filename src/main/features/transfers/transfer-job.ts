// A transfer job as the queue keeps it: plain data (its endpoints, what to copy and what is done) so that it can be
// saved, and run again after an interruption.
import type { ConflictAction, TransferDirection, TransferState } from '@shared/transfers/types'
import type { EndpointRef } from '../files/file-connections'

/** one thing to do: a folder to create, a file to copy, or (synchronization) a target to delete */
export interface PlanItem {
  source: string
  target: string
  directory?: boolean
  size?: number
  mtime?: number
  op?: 'delete'
  /** synchronization: the date is carried over and the result remembered */
  sync?: boolean
  after?: { size: number; mtime: number }
  started?: boolean
  done?: boolean
  skipped?: boolean
}

export interface TopItem {
  source: string
  target: string
}

interface Waiter {
  resolve(done: boolean): void
  reject(error: unknown): void
}

export interface Job {
  id: string
  connId: string | null
  direction: TransferDirection
  name: string
  state: TransferState
  done: number
  total: number
  started: number
  created: number
  elapsed: number
  scanned: boolean
  /** the bytes already done when this run started (the speed counts from there) */
  base: number
  serverIds: string[]
  priority: number
  order: number
  refs: { src: EndpointRef; dst: EndpointRef }
  top?: TopItem[]
  plan?: PlanItem[]
  /** the answer that applies to every conflict of the job */
  policy?: ConflictAction
  error?: string
  asking?: boolean
  firstStart?: number
  finished?: number
  // while it runs
  stream?: { destroy(error?: Error): void } | null
  stop?: 'pause' | 'cancel' | null
  waiters?: Waiter[]
  abortAsk?: (() => void) | null
  /** when its progress was last sent to the window */
  sent?: number
}

/** what run() is given beside the connection, direction and name */
export interface JobMeta {
  refs: Job['refs']
  top?: TopItem[]
  /** a plan made beforehand (synchronization): no scan, exactly these items */
  plan?: PlanItem[]
  serverIds?: string[]
  priority?: string
  /** added paused */
  hold?: boolean
  policy?: ConflictAction
}

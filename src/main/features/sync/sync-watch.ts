// Watching a synchronized folder: what a pair does in memory, the file system watcher, and what changed since the last
// run (only the paths that moved, or everything compared with the server again).
import type { SyncChange, SyncState } from '@shared/transfers/types'
import fs from 'node:fs'
import type { SyncPair } from './pair-store'
import * as sync from './sync'
import type { Compared, Exclude, Scan, ScanSide, Snapshot } from './sync'

export interface Watcher {
  close(): void
}
/** onChange(relative name | null when unknown, error?) */
export type WatchFn = (dir: string, onChange: (name: string | null, error?: Error) => void) => Watcher

/** fs.watch on the whole tree (macOS, Windows; Linux since Node 20) */
export const defaultWatch: WatchFn = (dir, onChange) => {
  const watcher = fs.watch(dir, { recursive: true }, (_, name) => onChange(name ? String(name) : null))
  watcher.on('error', e => onChange(null, e))
  return watcher
}

/** what a pair is doing now (only in memory) */
export interface Live {
  state?: SyncState
  error?: string
  pendingDeletes?: number
  conflicts?: number
  lastCount?: number
  watcher?: Watcher | null
  release?: (() => void) | null
  /** relative paths that moved since the last run */
  dirty: Set<string>
  /** compare everything with the server on the next run */
  full?: boolean
  /** the next run holds deletions back for the user's review */
  review?: boolean
  timer?: NodeJS.Timeout
  retry?: NodeJS.Timeout
  since?: number
  pending?: boolean
  busy?: boolean
  again?: boolean
}

/** what one run of watching takes care of */
export interface Turn {
  dirty: Set<string>
  full: boolean
  review: boolean
}

export interface Known {
  snapshot: Snapshot
  exclude: Exclude
}

export interface Found {
  items: SyncChange[]
  scanned: Compared
}

/** the watcher stops and its timers are cleared */
export function releaseLive(w: Live): void {
  w.watcher?.close()
  w.release?.()
  clearTimeout(w.timer)
  clearTimeout(w.retry)
}

/** a path inside another one that moved is covered by it */
const outermost = (dirty: Set<string>): string[] =>
  [...dirty].sort().filter((r, i, all) => !all.slice(0, i).some(a => r.startsWith(a + '/')))

/** only the paths that moved, against the snapshot (the server is not listed again) */
export async function movedChanges(side: ScanSide, pair: SyncPair, dirty: Set<string>, known: Known): Promise<Found> {
  const rels = outermost(dirty)
  const local: Scan = new Map()
  for (const rel of rels) {
    for (const [k, v] of await sync.scan(side, pair.local, known.exclude, { rel })) local.set(k, v)
  }
  const items = sync.changes(rels, local, known.snapshot, pair)
  const sent = items.filter(i => i.kind !== 'delete').map(i => i.rel)
  for (const rel of sync.parents(sent, known.snapshot, local)) {
    if (items.some(i => i.rel === rel)) continue
    const st = await side.info(sync.localPath(pair.local, rel))
    if (st?.isDirectory) items.push({ rel, kind: 'add', dir: true, local: { dir: true }, checked: true })
  }
  return { items, scanned: {} }
}

/** everything, compared with the server */
export async function fullChanges(
  sides: { local: ScanSide; remote: ScanSide },
  pair: SyncPair,
  known: Known,
): Promise<Found> {
  const [local, remote] = await Promise.all([
    sync.scan(sides.local, pair.local, known.exclude),
    sync.scan(sides.remote, pair.remote, known.exclude),
  ])
  const { items, same } = sync.diff(local, remote, known.snapshot, pair)
  return { items, scanned: { local, remote, same } }
}

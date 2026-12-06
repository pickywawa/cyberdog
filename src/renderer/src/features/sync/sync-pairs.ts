// How synchronized folders read: their state, the folder a path belongs to, the details of a difference.
import type { SyncChange, SyncKind, SyncPairView } from '@shared/transfers/types'
import { dateOf, sizeOf } from '../explorer/file-format'

type Translate = (key: string, vars?: Record<string, unknown>) => string

export const SYNC_KINDS: SyncKind[] = ['add', 'modify', 'delete', 'conflict']
/** rows drawn per group of the preview; the others follow the checkbox of the group */
export const SHOWN_ROWS = 800
export const DEFAULT_EXCLUDES = '.git, node_modules, .DS_Store, Thumbs.db, desktop.ini, *.swp, *~, *.tmp'

/** a long path keeps its start and, above all, its end (the folder's name): /Users/me/…/projects/site */
export function shortPath(path: string, max = 52): string {
  if (path.length <= max) return path
  return path.slice(0, Math.floor(max * 0.3)) + '…' + path.slice(-Math.ceil(max * 0.7))
}

export const folderName = (path: string): string =>
  path
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .pop() || path

export const isLive = (pair: SyncPairView): boolean => pair.state === 'watching' || pair.state === 'syncing'

/** the innermost synchronized folder holding `dir` on that server */
export function pairAt(pairs: SyncPairView[], serverId: string, dir: string): SyncPairView | undefined {
  const inside = (pair: SyncPairView) =>
    dir === pair.remote || dir.startsWith(pair.remote === '/' ? '/' : pair.remote + '/')
  return pairs
    .filter(pair => pair.serverId === serverId && dir && inside(pair))
    .sort((a, b) => b.remote.length - a.remote.length)[0]
}

export function stateText(pair: SyncPairView, t: Translate): string {
  const error = pair.state === 'error' && pair.error ? ` : ${pair.error}` : ''
  const parts = [t('sync.state.' + pair.state) + error]
  if (pair.pendingDeletes) parts.push(t('sync.pending_deletes', { n: pair.pendingDeletes }))
  if (pair.conflicts) parts.push(t('sync.conflicts', { n: pair.conflicts }))
  if (pair.lastSync) parts.push(t('sync.last', { time: dateOf(pair.lastSync) }))
  return parts.join(' · ')
}

/** why it differs, and the size and date of the side that wins (the server's date too for a conflict) */
export function changeDetail(change: SyncChange, t: Translate): string {
  const parts: string[] = []
  if (change.reason) parts.push(t('sync.r.' + change.reason))
  const side = change.kind === 'delete' ? change.remote : change.local
  if (side && !side.dir) parts.push(sizeOf(side.size ?? 0) + (side.mtime ? ` · ${dateOf(side.mtime)}` : ''))
  const remote = change.remote
  if (change.kind === 'conflict' && remote && !remote.dir && remote.mtime)
    parts.push(t('sync.server_date', { date: dateOf(remote.mtime) }))
  return parts.join(' · ')
}

/** the label of the button running the chosen differences (with watching to start after them) */
export function runLabel(chosen: number, watch: boolean, t: Translate): string {
  if (chosen) return t(watch ? 'sync.run_watch' : 'sync.run', { n: chosen })
  return watch ? t('sync.start_watch') : t('sync.run', { n: 0 })
}

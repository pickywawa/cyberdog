// Folder synchronization, local -> server: scan both sides, compare them, build the transfer plan.
// Pure (no Electron): sync-manager.ts runs it, the transfer queue (transfers.ts + transfer-files.ts) copies.
//
// Paths inside a pair are relative ("a/b.txt", always with "/"); the local root is an OS path, the remote one POSIX.
// A side is diskSide / sftpSide from transfer-files.ts (entries, info, ...).
//
// The snapshot is the state of the last synchronization, per relative path:
//   { d: 1 } a folder present on both sides, { l: [size, mtime], r: [size, mtime] } a file as it was on each side.
// It tells a file deleted here from a file added on the server, and a file changed here from one changed there:
// a file only on the server is deleted only when it was synchronized before.
import type { SyncChange, SyncSide } from '@shared/transfers/types'
import path from 'node:path'
import type { PlanItem } from '../transfers/transfer-job'
import { localJoin, type Side } from '../transfers/transfer-sides'

const posix = path.posix

export const DEFAULT_EXCLUDES = '.git, node_modules, .DS_Store, Thumbs.db, desktop.ini, *.swp, *~, *.tmp'
/** ms: SFTP dates have one-second precision, FAT two */
const SLACK = 2000

/** a file or folder found by scan() */
export interface Scanned {
  dir: boolean
  size: number
  mtime: number
}
/** relative path -> what is there */
export type Scan = Map<string, Scanned>
/** [size, mtime] */
export type FileState = [number, number]
export interface SnapshotEntry {
  d?: 1
  l?: FileState
  r?: FileState
}
export type Snapshot = Record<string, SnapshotEntry>
export type Exclude = (rel: string) => boolean
/** what scan() needs of a side */
export type ScanSide = Pick<Side, 'info' | 'entries' | 'join'>

/** an item of the plan given to the transfer queue */
export interface SyncPlanItem extends PlanItem {
  rel: string
}

interface DeleteOption {
  deleteRemote?: boolean
}

const WILDCARDS = new Map([
  ['**', '.*'],
  ['*', '[^/]*'],
  ['?', '[^/]'],
])
const escapeRe = (s: string): string => s.replace(/[.+^${}()|[\]\\]/g, '\\$&')
const caseFlag = (): string => (process.platform === 'win32' || process.platform === 'darwin' ? 'i' : '')

function patternRe(pattern: string): RegExp {
  const body = pattern
    .split(/(\*\*|\*|\?)/)
    .map(s => WILDCARDS.get(s) ?? escapeRe(s))
    .join('')
  return new RegExp(`^${body}$`, caseFlag())
}

/**
 * "*.swp, node_modules, build/*.map" -> rel => excluded?
 * A pattern without "/" applies to every name in the path (so a folder excludes what it holds),
 * one with "/" to the path from the root of the pair. * and ? stop at "/", ** does not.
 */
export function excluder(text: unknown): Exclude {
  const patterns = String(text || '')
    .split(/[,\n]/)
    .map(s => s.trim().replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
  const names = patterns.filter(p => !p.includes('/')).map(patternRe)
  const paths = patterns.filter(p => p.includes('/')).map(patternRe)
  return rel => {
    const parts = rel.split('/')
    if (parts.some(n => names.some(re => re.test(n)))) return true
    return parts.some((_, i) => paths.some(re => re.test(parts.slice(0, i + 1).join('/'))))
  }
}

const relJoin = (a: string, b: string): string => (a ? `${a}/${b}` : b)
export const localPath = (root: string, rel: string): string => (rel ? localJoin(root, ...rel.split('/')) : root)
export const remotePath = (root: string, rel: string): string => (rel ? posix.join(root, rel) : root)
/** a side joins its own way (OS paths on the disk, POSIX on a server) */
const join = (side: ScanSide, root: string, rel: string): string => (rel ? side.join(root, ...rel.split('/')) : root)
const DIR: Scanned = { dir: true, size: 0, mtime: 0 }

interface ScanOptions {
  rel?: string
  /** called before each folder is listed: throws to stop */
  check?: () => void
}

/**
 * Everything under root (or under root/rel): Map rel -> { dir, size, mtime }. Links to folders are not followed
 * (nothing outside the pair is touched), links on the server are left alone. A missing root gives an empty map.
 */
export async function scan(
  side: ScanSide,
  root: string,
  exclude: Exclude = () => false,
  { rel = '', check = () => {} }: ScanOptions = {},
): Promise<Scan> {
  const out: Scan = new Map()
  const start = await side.info(join(side, root, rel))
  if (!start) return out
  if (!start.isDirectory) {
    if (rel) out.set(rel, { dir: false, size: start.size, mtime: start.mtime })
    return out
  }
  if (rel) out.set(rel, { ...DIR })
  const walk = async (r: string): Promise<void> => {
    check()
    for (const e of await side.entries(join(side, root, r))) {
      const child = relJoin(r, e.name)
      if (exclude(child) || e.isLink) continue
      out.set(child, e.isDirectory ? { ...DIR } : { dir: false, size: e.size ?? 0, mtime: e.mtime ?? 0 })
      if (e.isDirectory) await walk(child)
    }
  }
  await walk(rel)
  return out
}

const sameAs = (x: Scanned | undefined, pair: FileState | undefined, slack: number): boolean =>
  !!x && !!pair && x.size === pair[0] && Math.abs((x.mtime || 0) - (pair[1] || 0)) <= slack
const fileState = (x: Scanned): FileState => [x.size, x.mtime]
const info = (x: Scanned): SyncSide => (x.dir ? { dir: true } : { size: x.size, mtime: x.mtime })

/** what the comparison of one path found */
interface Verdict {
  item?: SyncChange
  same?: boolean
  /** a folder gone from one side as a whole: what it holds is not listed */
  gone?: boolean
}

const added = (rel: string, L: Scanned): Verdict => ({
  item: { rel, kind: 'add', dir: L.dir, local: info(L), checked: true },
})

/** only on the server: deleted there only when it was synchronized before */
function removed(rel: string, R: Scanned, S: SnapshotEntry | undefined, del: boolean): Verdict {
  const reason = S ? undefined : 'only_remote'
  return { gone: R.dir, item: { rel, kind: 'delete', dir: R.dir, remote: info(R), checked: del && !!S, reason } }
}

/** the snapshot, or the sizes and dates, say both sides hold the same file */
function inSync(L: Scanned, R: Scanned, S: SnapshotEntry | undefined): boolean {
  if (S?.l && sameAs(L, S.l, 1) && sameAs(R, S.r, SLACK)) return true
  return L.size === R.size && Math.abs(L.mtime - R.mtime) <= SLACK
}

/** the server's file changed since the last synchronization (or, never synchronized, is newer) */
const remoteChanged = (L: Scanned, R: Scanned, S: SnapshotEntry | undefined): boolean =>
  S?.r ? !sameAs(R, S.r, SLACK) : R.mtime > L.mtime + SLACK

function bothFiles(rel: string, L: Scanned, R: Scanned, S: SnapshotEntry | undefined): Verdict {
  if (inSync(L, R, S)) return { same: true }
  const sides = { local: info(L), remote: info(R) }
  if (!remoteChanged(L, R, S)) return { item: { rel, kind: 'modify', dir: false, ...sides, checked: true } }
  const localChanged = !S?.l || !sameAs(L, S.l, 1)
  const reason = S?.r ? 'remote_changed' : 'remote_newer'
  return { item: { rel, kind: 'conflict', dir: false, ...sides, checked: false, reason, localChanged } }
}

/** one path on each side and in the snapshot */
interface Found {
  L: Scanned | undefined
  R: Scanned | undefined
  S: SnapshotEntry | undefined
}

function compareOne(rel: string, { L, R, S }: Found, del: boolean): Verdict {
  if (!R) return L ? added(rel, L) : {}
  if (!L) return removed(rel, R, S, del)
  if (L.dir !== R.dir) {
    const sides = { local: info(L), remote: info(R) }
    return {
      gone: R.dir,
      item: { rel, kind: 'conflict', dir: L.dir, ...sides, checked: false, reason: 'type_differs' },
    }
  }
  if (L.dir) return { same: true }
  return bothFiles(rel, L, R, S)
}

/**
 * local, remote: maps from scan(); snapshot: from the last sync ({} the first time).
 * -> { items, same } where items are the differences (sorted by path) and same the paths already in sync (files and
 * folders), for the next snapshot. checked: what the preview selects by default (and what watching applies on its own).
 */
export function diff(
  local: Scan,
  remote: Scan,
  snapshot: Snapshot = {},
  { deleteRemote = false }: DeleteOption = {},
): { items: SyncChange[]; same: string[] } {
  const items: SyncChange[] = []
  const same: string[] = []
  const rels = [...new Set([...local.keys(), ...remote.keys()])].sort()
  let gone: string | null = null
  for (const rel of rels) {
    if (gone && rel.startsWith(gone + '/')) continue
    const verdict = compareOne(rel, { L: local.get(rel), R: remote.get(rel), S: snapshot[rel] }, deleteRemote)
    if (verdict.gone) gone = rel
    if (verdict.same) same.push(rel)
    if (verdict.item) items.push(verdict.item)
  }
  return { items, same }
}

/** '' is the pair's own folder */
const depth = (x: { rel: string }): number => (x.rel ? x.rel.split('/').length : 0)

/**
 * Selected differences -> plan for the transfer queue (transfer-files.ts): deletions first (deepest first),
 * then folders (outermost first), then files. A conflict between a file and a folder replaces what is on the server.
 */
export function plan(items: SyncChange[], localRoot: string, remoteRoot: string): SyncPlanItem[] {
  const deletes: SyncPlanItem[] = []
  const dirs: SyncPlanItem[] = []
  const files: SyncPlanItem[] = []
  const del = (it: SyncChange, directory: boolean): void => {
    const target = remotePath(remoteRoot, it.rel)
    deletes.push({ op: 'delete', rel: it.rel, source: '', target, directory, size: 0 })
  }
  for (const it of items) {
    if (it.kind === 'delete') {
      del(it, !!it.dir)
      continue
    }
    if (it.kind === 'conflict' && it.remote && it.local && !!it.remote.dir !== !!it.local.dir) del(it, !!it.remote.dir)
    const source = localPath(localRoot, it.rel)
    const target = remotePath(remoteRoot, it.rel)
    if (it.dir) dirs.push({ rel: it.rel, source, target, directory: true })
    else files.push({ rel: it.rel, source, target, size: it.local?.size, mtime: it.local?.mtime, sync: true })
  }
  deletes.sort((a, b) => depth(b) - depth(a))
  dirs.sort((a, b) => depth(a) - depth(b))
  return [...deletes, ...dirs, ...files]
}

/** Folders the plan needs on the server for these relative paths (a file changed in a new folder) */
export function parents(rels: string[], snapshot: Snapshot, local: Scan): string[] {
  const need = new Set<string>()
  for (const rel of rels) {
    const parts = rel.split('/')
    for (let i = 1; i < parts.length; i++) {
      const p = parts.slice(0, i).join('/')
      if (!snapshot[p]?.d && local.get(p)?.dir) need.add(p)
    }
  }
  return [...need]
}

/** what a run compared beforehand (a full comparison), for the snapshot */
export interface Compared {
  local?: Scan
  remote?: Scan
  same?: string[]
}

const within = (k: string, rel: string): boolean => k === rel || k.startsWith(rel + '/')

function forget(snapshot: Snapshot, rel: string): void {
  for (const k of Object.keys(snapshot)) if (within(k, rel)) Reflect.deleteProperty(snapshot, k)
}

function remember(snapshot: Snapshot, item: SyncPlanItem): void {
  if (item.op === 'delete') forget(snapshot, item.rel)
  else if (item.directory) {
    if (item.rel) snapshot[item.rel] = { d: 1 }
  } else if (item.after)
    snapshot[item.rel] = { l: [item.size ?? 0, item.mtime ?? 0], r: [item.after.size, item.after.mtime] }
}

/** The snapshot after a run. done: plan items that completed; same: from diff (in sync without copying anything). */
export function nextSnapshot(
  previous: Snapshot,
  { local, remote, same = [] }: Compared,
  done: SyncPlanItem[],
): Snapshot {
  const next = { ...previous }
  for (const rel of same) {
    const L = local?.get(rel)
    const R = remote?.get(rel)
    if (L && R) next[rel] = L.dir ? { d: 1 } : { l: fileState(L), r: fileState(R) }
  }
  for (const item of done) remember(next, item)
  return next
}

/** what changes() keeps while it goes through the paths that moved */
interface Walk {
  items: SyncChange[]
  seen: Set<string>
  local: Scan
  snapshot: Snapshot
  deleteRemote: boolean
}

const known = (w: Walk, rel: string): string[] => Object.keys(w.snapshot).filter(k => within(k, rel))

function goneHere(w: Walk, rel: string): void {
  const S = w.snapshot[rel]
  if (!S || w.seen.has(rel)) return
  w.seen.add(rel)
  w.items.push({ rel, kind: 'delete', dir: !!S.d || known(w, rel).length > 1, checked: w.deleteRemote })
}

function changedUnder(w: Walk, rel: string): void {
  for (const [r, L] of w.local) {
    if (!within(r, rel) || w.seen.has(r)) continue
    w.seen.add(r)
    const S = w.snapshot[r]
    if (L.dir) {
      if (!S?.d) w.items.push({ rel: r, kind: 'add', dir: true, local: { dir: true }, checked: true })
      continue
    }
    if (!S?.l || !sameAs(L, S.l, 1))
      w.items.push({ rel: r, kind: S ? 'modify' : 'add', dir: false, local: info(L), checked: true })
  }
}

/** what the folder held and no longer does */
function emptied(w: Walk, rel: string): void {
  const coveredBy = (k: string): boolean => w.items.some(i => i.kind === 'delete' && k.startsWith(i.rel + '/'))
  for (const k of known(w, rel)) {
    if (w.local.has(k) || w.seen.has(k) || coveredBy(k)) continue
    w.seen.add(k)
    w.items.push({ rel: k, kind: 'delete', dir: !!w.snapshot[k]?.d, checked: w.deleteRemote })
  }
}

/**
 * Watching: what changed under the local paths that moved (fs.watch), against the snapshot alone (the server is not
 * listed again). local: a scan of those paths. -> items as diff() gives them.
 */
export function changes(
  dirty: Iterable<string>,
  local: Scan,
  snapshot: Snapshot,
  { deleteRemote = false }: DeleteOption = {},
): SyncChange[] {
  const w: Walk = { items: [], seen: new Set(), local, snapshot, deleteRemote }
  for (const rel of dirty) {
    if (!local.has(rel)) {
      goneHere(w, rel)
      continue
    }
    changedUnder(w, rel)
    if (local.get(rel)?.dir) emptied(w, rel)
  }
  // a folder's deletion covers what it holds
  const dirs = w.items.filter(i => i.kind === 'delete' && i.dir).map(i => i.rel)
  return w.items
    .filter(i => !(i.kind === 'delete' && dirs.some(d => i.rel.startsWith(d + '/'))))
    .sort((a, b) => (a.rel < b.rel ? -1 : 1))
}

/** Watching applies deletions on its own only when they are few: an emptied or unmounted folder must not empty the server. */
export function tooManyDeletes(count: number, snapshot: Snapshot): boolean {
  const files = Object.values(snapshot).filter(x => x.l).length
  return count > 50 || (files >= 20 && count > files / 2)
}

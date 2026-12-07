// Synchronized folder pairs (a local folder kept in sync with a folder on a server): saved pairs, comparisons,
// runs through the transfer queue, and watching ("keep the server up to date").
// No Electron here: sync/ipc.ts gives the dependencies, the tests give their own.
import type { SyncChange, SyncComparison, SyncPairView, SyncResult } from '@shared/transfers/types'
import crypto from 'node:crypto'
import path from 'node:path'
import type { EndpointRef } from '../files/file-connections'
import type { JobMeta } from '../transfers/transfer-job'
import { cleanPair, SyncStore, type PairInput, type SyncPair } from './pair-store'
import * as sync from './sync'
import type { Compared, Exclude, Scan, ScanSide, SyncPlanItem } from './sync'
import {
  defaultWatch,
  fullChanges,
  movedChanges,
  releaseLive,
  type Found,
  type Live,
  type Turn,
  type WatchFn,
} from './sync-watch'

export type { Watcher, WatchFn } from './sync-watch'

const DEBOUNCE = 400
const MAX_WAIT = 3000
const RETRY = 30000
const COMPARISON_KEPT = 30 * 60000

export interface SyncDeps {
  /** saved pairs (JSON) */
  file: string
  /** snapshots, one file per pair */
  dir: string
  /** the transfer queue, whose jobs copy */
  transfers: { run(connId: null, direction: 'sync', name: string, meta: JobMeta): Promise<boolean> }
  /** the side of an endpoint ({ disk: true } or { serverId }) */
  side(ref: EndpointRef): ScanSide | Promise<ScanSide>
  /** the pairs changed */
  send?(views: SyncPairView[]): void
  /** a message for the user */
  notify?(text: string, error?: boolean): void
  t?(key: string, vars?: Record<string, unknown>): string
  /** lets the app read the folder (sandboxed build: security-scoped bookmark) -> release() */
  access?(pair: SyncPair): () => void
  /** defaults to fs.watch, recursive */
  watch?: WatchFn
}

/** a comparison waiting for the user's choice */
interface Comparison extends Compared {
  pair: SyncPair
  local: Scan
  remote: Scan
  items: SyncChange[]
  at: number
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const normalRemote = (remote: unknown): string => '/' + String(remote || '/').replace(/^\/+|\/+$/g, '')
const folderAdd = (rel: string): SyncChange => ({ rel, kind: 'add', dir: true, local: { dir: true }, checked: true })
/** a pair that changes folders forgets its last synchronization */
const movedPair = (old: SyncPair, pair: SyncPair): boolean =>
  old.local !== pair.local || old.remote !== pair.remote || old.serverId !== pair.serverId

export class SyncManager {
  readonly store: SyncStore
  pairs: SyncPair[]
  /** pair id -> what it is doing */
  readonly live = new Map<string, Live>()
  /** token -> a comparison waiting for the user's choice */
  readonly compares = new Map<string, Comparison>()
  private readonly d: Required<SyncDeps>

  constructor(deps: SyncDeps) {
    const defaults = { watch: defaultWatch, access: () => () => {}, notify: () => {}, send: () => {} }
    this.d = { ...defaults, t: (k: string) => k, ...deps }
    this.store = new SyncStore(deps.file, deps.dir)
    this.pairs = this.store.load()
  }

  // ---- saved pairs ----
  private persist(): void {
    this.store.persist(this.pairs)
  }

  get(id: string): SyncPair | undefined {
    return this.pairs.find(p => p.id === id)
  }

  view(p: SyncPair): SyncPairView {
    const w = this.live.get(p.id ?? '')
    const { bookmark: _bookmark, ...v } = p
    const state = w?.state || (p.watch ? 'stopped' : 'idle')
    const counts = { pendingDeletes: w?.pendingDeletes || 0, conflicts: w?.conflicts || 0, lastCount: w?.lastCount }
    return { ...v, id: p.id ?? '', state, error: w?.error, ...counts }
  }

  list(serverId?: string): SyncPairView[] {
    return this.pairs.filter(p => !serverId || p.serverId === serverId).map(p => this.view(p))
  }

  private changed(): void {
    this.d.send(this.list())
  }

  private checkInput(input: PairInput): void {
    if (!input?.local || !path.isAbsolute(String(input.local))) throw new Error(this.d.t('sync.err_local'))
    if (!input.serverId) throw new Error('serverId')
  }

  /** Adds or updates a pair. A pair that changes folders forgets its last synchronization. */
  save(input: PairInput): SyncPairView {
    this.checkInput(input)
    const old = input.id ? this.get(input.id) : undefined
    const id = old?.id || crypto.randomUUID()
    const pair = cleanPair({ ...old, ...input, id, remote: normalRemote(input.remote) })
    if (old && movedPair(old, pair)) {
      this.stop(id)
      this.store.forget(id)
      delete pair.lastSync
    }
    if (old) this.pairs[this.pairs.indexOf(old)] = pair
    else this.pairs.push(pair)
    this.persist()
    if (!pair.watch) this.stop(id)
    this.changed()
    return this.view(pair)
  }

  remove(id: string): void {
    this.stop(id)
    this.pairs = this.pairs.filter(p => p.id !== id)
    this.store.forget(id)
    this.persist()
    this.changed()
  }

  // ---- compare, then run what the user picked ----
  /** the local side, once the pair's folder is known to be there */
  private async localSide(pair: SyncPair): Promise<ScanSide> {
    const side = await this.d.side({ disk: true })
    if (!(await side.info(pair.local))?.isDirectory) throw new Error(this.d.t('sync.err_missing', { path: pair.local }))
    return side
  }

  /** target: a saved pair's id, or { serverId, local, remote, excludes, deleteRemote } for a one-off comparison */
  async compare(target: string | PairInput): Promise<SyncComparison> {
    const pair = typeof target === 'string' ? this.get(target) : cleanPair({ ...target, id: null })
    if (!pair) throw new Error('Unknown pair')
    const release = this.d.access(pair)
    try {
      const sides = { local: await this.localSide(pair), remote: await this.d.side({ serverId: pair.serverId }) }
      const snapshot = pair.id ? this.store.snapshot(pair.id) : {}
      const found = await fullChanges(sides, pair, { snapshot, exclude: sync.excluder(pair.excludes) })
      const { local = new Map(), remote = new Map(), same = [] } = found.scanned
      const { items } = found
      const token = crypto.randomUUID()
      this.compares.set(token, { pair, local, remote, items, same, at: Date.now() })
      for (const [k, c] of this.compares) if (Date.now() - c.at > COMPARISON_KEPT) this.compares.delete(k)
      const remoteMissing = !remote.size && !(await sides.remote.info(pair.remote))
      return { token, id: pair.id, local: pair.local, remote: pair.remote, items, same: same.length, remoteMissing }
    } finally {
      release()
    }
  }

  /**
   * Runs the chosen differences (relative paths) of a comparison. watch: start watching once done (saved pairs).
   * Resolves when the transfer ends.
   */
  async apply(token: string, rels: string[], { watch = false } = {}): Promise<SyncResult> {
    const c = this.compares.get(token)
    if (!c) throw new Error('Comparison expired')
    this.compares.delete(token)
    const chosen = new Set(rels)
    const items = c.items.filter(i => chosen.has(i.rel))
    const pair = (c.pair.id && this.get(c.pair.id)) || c.pair
    const sent = items.filter(i => i.kind !== 'delete').map(i => i.rel)
    // folders that must exist on the server for the chosen files
    const extra = sync.parents(sent, {}, c.local).filter(r => c.remote.get(r)?.dir !== true && !chosen.has(r))
    // and the pair's own folder, the first time
    if (!c.remote.size && sent.length) extra.unshift('')
    const result = await this.run(pair, [...extra.map(folderAdd), ...items], c)
    if (pair.id && result.ok) this.applied(pair, watch)
    return result
  }

  private applied(pair: SyncPair, watch: boolean): void {
    const w = this.live.get(pair.id ?? '')
    if (w) Object.assign(w, { pendingDeletes: 0, conflicts: 0 })
    if (watch && !pair.watch) {
      pair.watch = true
      this.persist()
    }
    if (pair.watch && pair.id) this.start(pair.id, { initial: false })
  }

  /**
   * One job in the queue for these differences; the snapshot follows what completed.
   * quiet: no message when it fails (watching retries on its own and already shows the error)
   */
  async run(pair: SyncPair, items: SyncChange[], scanned: Compared = {}, { quiet = false } = {}): Promise<SyncResult> {
    const live = pair.id ? this.state(pair.id) : null
    const plan = sync.plan(items, pair.local, pair.remote)
    if (!plan.length) {
      this.remember(pair, scanned, plan)
      this.changed()
      return { ok: true, sent: 0, deleted: 0 }
    }
    if (live) {
      Object.assign(live, { state: 'syncing', error: undefined })
      this.changed()
    }
    const release = this.d.access(pair)
    try {
      return await this.transfer(pair, plan, live)
    } catch (e) {
      if (live) Object.assign(live, { state: live.watcher ? 'error' : undefined, error: messageOf(e) })
      const failed = this.d.t('sync.failed', { name: path.basename(pair.local), error: messageOf(e) })
      if (!quiet) this.d.notify(failed, true)
      throw e
    } finally {
      this.remember(pair, scanned, plan) // what did complete is remembered, even after a failure
      release()
      this.changed()
    }
  }

  private async transfer(pair: SyncPair, plan: SyncPlanItem[], live: Live | null): Promise<SyncResult> {
    const sent = plan.filter(i => i.sync).length
    const deleted = plan.filter(i => i.op === 'delete').length
    const name = path.basename(pair.local)
    const refs = { src: { disk: true }, dst: { serverId: pair.serverId } }
    const meta: JobMeta = { refs, serverIds: [pair.serverId], policy: 'overwrite', plan }
    const done = await this.d.transfers.run(null, 'sync', name, meta)
    if (live) Object.assign(live, { state: live.watcher ? 'watching' : undefined, lastCount: sent + deleted })
    if (done) this.d.notify(this.d.t('sync.done', { name, sent, deleted }))
    return { ok: done, sent, deleted }
  }

  private remember(pair: SyncPair, scanned: Compared, plan: SyncPlanItem[]): void {
    if (!pair.id) return
    const done = plan.filter(i => i.done)
    this.store.saveSnapshot(pair.id, sync.nextSnapshot(this.store.snapshot(pair.id), scanned, done))
    pair.lastSync = Date.now()
    this.persist()
  }

  // ---- watching ----
  private state(id: string): Live {
    let w = this.live.get(id)
    if (!w) this.live.set(id, (w = { dirty: new Set() }))
    return w
  }

  watching(id: string): boolean {
    return !!this.live.get(id)?.watcher
  }

  /**
   * Starts watching a pair (saved as watched). initial: compare with the server first (when it was not running:
   * changes made while the app was closed are sent; deletions wait for the user's review).
   */
  start(id: string, { initial = true } = {}): void {
    const pair = this.get(id)
    if (!pair) return
    if (!pair.watch) {
      pair.watch = true
      this.persist()
    }
    const w = this.state(id)
    if (w.watcher) return this.changed()
    Object.assign(w, { dirty: new Set(), full: initial, review: initial, state: 'watching', error: undefined })
    w.pendingDeletes = 0
    w.release = this.d.access(pair)
    try {
      w.watcher = this.d.watch(pair.local, this.onChange(id, w, sync.excluder(pair.excludes)))
    } catch (e) {
      this.fail(id, e)
      return
    }
    if (initial) this.schedule(id, 0)
    this.changed()
  }

  private onChange(id: string, w: Live, exclude: Exclude): (name: string | null, error?: Error) => void {
    return (name, error) => {
      if (error) return this.fail(id, error)
      if (!name) w.full = true
      else {
        const rel = name.split(path.sep).join('/')
        if (exclude(rel)) return
        w.dirty.add(rel)
      }
      this.schedule(id)
    }
  }

  /** Stops watching. keep: the pair stays marked as watched (it starts again when its server is opened) */
  stop(id: string, { keep = true } = {}): void {
    const w = this.live.get(id)
    if (w) releaseLive(w)
    this.live.delete(id)
    const pair = this.get(id)
    if (pair && !keep && pair.watch) {
      pair.watch = false
      this.persist()
    }
    this.changed()
  }

  private fail(id: string, error: unknown): void {
    const w = this.live.get(id)
    if (w) {
      w.watcher?.close()
      w.release?.()
      Object.assign(w, { watcher: null, release: null, state: 'error', error: messageOf(error) })
    }
    this.changed()
  }

  /** a server was opened: its watched pairs start */
  serverOpened(serverId: string): void {
    for (const p of this.pairs) if (p.watch && p.id && p.serverId === serverId && !this.watching(p.id)) this.start(p.id)
  }

  /** the computer woke up: everything is compared again */
  rescanAll(): void {
    for (const [id, w] of this.live) {
      if (!w.watcher) continue
      w.full = true
      this.schedule(id, 0)
    }
  }

  private schedule(id: string, delay = DEBOUNCE): void {
    const w = this.live.get(id)
    if (!w) return
    w.since ||= Date.now()
    w.pending = true
    clearTimeout(w.timer)
    w.timer = setTimeout(() => void this.flush(id), Date.now() - w.since > MAX_WAIT ? 0 : delay)
    w.timer.unref?.()
  }

  /** Sends what changed since the last run. One run at a time per pair; changes during a run wait for the next one. */
  private async flush(id: string): Promise<void> {
    const w = this.live.get(id)
    const pair = this.get(id)
    if (w) w.pending = false
    if (!w || !pair || !w.watcher) return
    if (w.busy) {
      w.again = true
      return
    }
    const turn: Turn = { dirty: w.dirty, full: !!w.full, review: !!w.review }
    Object.assign(w, { busy: true, since: 0, dirty: new Set(), full: false, review: false })
    try {
      await this.sendChanges(pair, w, turn)
      if (w.state === 'error') Object.assign(w, { state: 'watching', error: undefined })
    } catch (e) {
      this.retryLater(id, w, turn, e)
    } finally {
      this.flushed(id, w)
    }
  }

  /** what moved during the run is sent next */
  private flushed(id: string, w: Live): void {
    w.busy = false
    this.changed()
    if (this.live.get(id) !== w || w.state === 'error') return
    if (w.again || w.dirty.size || w.full) {
      w.again = false
      this.schedule(id)
    }
  }

  /** the server is unreachable or the job failed: what moved is tried again later */
  private retryLater(id: string, w: Live, turn: Turn, e: unknown): void {
    for (const r of turn.dirty) w.dirty.add(r)
    if (turn.full) w.full = true
    Object.assign(w, { state: 'error', error: messageOf(e) })
    clearTimeout(w.retry)
    w.retry = setTimeout(() => this.schedule(id, 0), RETRY)
    w.retry.unref?.()
  }

  private async changesOf(pair: SyncPair, w: Live, turn: Turn): Promise<Found> {
    const local = await this.localSide(pair)
    const known = { snapshot: this.store.snapshot(pair.id ?? ''), exclude: sync.excluder(pair.excludes) }
    if (!turn.full) return movedChanges(local, pair, turn.dirty, known)
    const found = await fullChanges({ local, remote: await this.d.side({ serverId: pair.serverId }) }, pair, known)
    w.conflicts = found.items.filter(i => i.kind === 'conflict').length
    return found
  }

  private async sendChanges(pair: SyncPair, w: Live, turn: Turn): Promise<void> {
    const { items, scanned } = await this.changesOf(pair, w, turn)
    // deletions: applied on their own only when asked for, few, and not on the first pass after a (re)start
    const deletes = items.filter(i => i.kind === 'delete' && i.checked)
    const hold = turn.review || sync.tooManyDeletes(deletes.length, this.store.snapshot(pair.id ?? ''))
    w.pendingDeletes = hold ? deletes.length : 0
    if (hold && deletes.length) this.d.notify(this.d.t('sync.pending_deletes', { n: deletes.length }), true)
    const todo = items.filter(i => i.checked && (i.kind !== 'delete' || !hold))
    if (todo.length || turn.full) await this.run(pair, todo, scanned, { quiet: w.state === 'error' })
  }

  /** resolves once a pair has nothing waiting nor running (tests) */
  async settled(id: string): Promise<void> {
    const busy = (): boolean => {
      const w = this.live.get(id)
      return !!w && !!(w.pending || w.busy)
    }
    while (busy()) await new Promise(r => setTimeout(r, 20))
  }

  close(): void {
    for (const w of this.live.values()) releaseLive(w)
    this.live.clear()
  }
}

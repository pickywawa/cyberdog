// The transfer queue. A job keeps its plan (what to copy, what is done) so that an interrupted or paused transfer can
// be resumed: finished files are skipped and the partial one continues where it stopped when both ends allow it.
// Jobs wait in the queue ('queued') until one of the `limit` slots is free; the highest priority goes first, then the
// order of the queue. A paused job keeps its place but is not started until it is resumed. With a `file`,
// unfinished jobs are remembered across restarts and come back as "interrupted". The runner does the copying
// (transfer-files.ts).
import crypto from 'node:crypto'
import type { ConflictAction, ConflictAnswer, TransferState, TransferView } from '@shared/transfers/types'
import type { Job, JobMeta } from './transfer-job'
import { restoreJobs, saveJobs } from './transfer-store'

export const PRIORITY: Record<string, number> = { high: 1, normal: 0, low: -1 }
const PENDING: TransferState[] = ['queued', 'paused']
const RESUMABLE: TransferState[] = ['paused', 'error', 'cancelled', 'interrupted']
const FINISHED: TransferState[] = ['done', 'cancelled', 'error']
const KEPT_FINISHED = 50
const PROGRESS_EVERY = 150

const clampLimit = (n: unknown): number => Math.max(1, Math.min(10, Math.round(Number(n)) || 1))

export type Send = (channel: string, payload: unknown) => void
export type Runner = (job: Job, resuming: boolean) => Promise<unknown>
/** asks the user what to do with a file that already exists */
export type Ask = (job: Job, conflict: object) => Promise<ConflictAnswer>

const stopError = (why: Job['stop']): Error => new Error(why === 'pause' ? 'Transfer paused' : 'Transfer cancelled')

/** the speed of a running job (bytes/s since this run started) */
function speedOf(job: Job): number {
  const seconds = (Date.now() - job.started) / 1000
  return job.state === 'running' && seconds > 0 ? (job.done - (job.base || 0)) / seconds : 0
}

function resumable(job: Job): boolean {
  const unfinished = job.plan ? job.plan.some(item => !item.done) : job.state === 'paused' || !!job.top
  return RESUMABLE.includes(job.state) && unfinished
}

/** a download on this computer: what "Show in Finder / Explorer" opens */
const localOf = (job: Job): string | undefined => (job.refs?.dst?.disk ? job.top?.[0]?.target : undefined)

/** what the window shows of a job: its speed and what is left, never its plan or endpoints */
function viewOf(job: Job): TransferView {
  const {
    stream: _s,
    plan,
    top: _t,
    refs: _r,
    waiters: _w,
    stop: _st,
    policy: _p,
    abortAsk: _a,
    base: _b,
    ...fields
  } = job
  const speed = speedOf(job)
  const local = localOf(job)
  return {
    ...(fields as Omit<TransferView, 'speed' | 'remaining' | 'resumable' | 'skipped' | 'connId'>),
    connId: job.connId as string,
    speed,
    remaining: speed > 0 ? Math.max(0, (job.total - job.done) / speed) : null,
    resumable: resumable(job),
    skipped: plan ? plan.filter(item => item.skipped).length : 0,
    ...(local ? { local } : {}),
  }
}

export class Transfers {
  readonly items = new Map<string, Job>()
  ask: Ask | null = null
  private limit: number
  private seq = 0
  private saving: NodeJS.Timeout | null = null

  constructor(
    private readonly send: Send,
    private readonly file: string | null,
    private readonly runner: Runner,
    { limit = 2 }: { limit?: number } = {},
  ) {
    this.limit = clampLimit(limit)
    for (const job of restoreJobs(file)) this.items.set(job.id, { ...job, order: ++this.seq })
  }

  setLimit(n: unknown): void {
    this.limit = clampLimit(n)
    this.pump()
  }

  list(): TransferView[] {
    return [...this.items.values()].sort((a, b) => a.order - b.order).map(viewOf)
  }

  view(job: Job): TransferView {
    return viewOf(job)
  }

  /** the progress of a job, at most every 150 ms unless forced */
  emit(job: Job, force = false): void {
    if (force || Date.now() - (job.sent || 0) > PROGRESS_EVERY) {
      job.sent = Date.now()
      this.send('transfer:update', viewOf(job))
    }
    this.save()
  }

  /** adds a job; resolves when it ends: true when completed, false when cancelled; rejects when it fails */
  run(connId: string | null, direction: Job['direction'], name: string, meta: JobMeta): Promise<boolean> {
    const now = Date.now()
    const job: Job = {
      ...{ id: crypto.randomUUID(), connId, direction, name, state: meta.hold ? 'paused' : 'queued' },
      ...{ done: 0, total: 0, started: now, created: now, elapsed: 0, scanned: false, base: 0 },
      ...{ refs: meta.refs, top: meta.top, serverIds: meta.serverIds || [], policy: meta.policy },
      ...{ priority: PRIORITY[meta.priority ?? ''] ?? 0, order: ++this.seq },
    }
    if (meta.plan) {
      const total = meta.plan.reduce((sum, item) => sum + (item.directory || item.op ? 0 : item.size || 0), 0)
      Object.assign(job, { plan: meta.plan, scanned: true, total })
    }
    this.items.set(job.id, job)
    const finished = this.wait(job)
    this.emit(job, true)
    this.pump()
    return finished
  }

  /** throws when the job was paused or cancelled: the runner stops there */
  check(job: Job): void {
    if (job.stop) throw stopError(job.stop)
  }

  // ---- queue controls ----

  cancel(id: string): void {
    const job = this.items.get(id)
    if (job?.state === 'running') return this.interrupt(job, 'cancel')
    if (!job || !PENDING.includes(job.state)) return
    job.state = 'cancelled'
    this.emit(job, true)
    this.save(true)
    this.settle(job)
    this.pump()
  }

  cancelConnection(connId: string): void {
    for (const job of this.items.values()) if (job.connId === connId) this.cancel(job.id)
  }

  pause(id: string): void {
    const job = this.items.get(id)
    if (job?.state === 'running') return this.interrupt(job, 'pause')
    if (job?.state !== 'queued') return
    job.state = 'paused'
    this.emit(job, true)
    this.save(true)
  }

  /** a paused, interrupted, cancelled or failed job goes back to the queue; resolves like run() */
  resume(id: string): Promise<boolean> {
    const job = this.items.get(id)
    if (!job || !resumable(job)) return Promise.reject(new Error('Nothing to resume'))
    Object.assign(job, { state: 'queued', error: undefined })
    const finished = this.wait(job)
    this.emit(job, true)
    this.pump()
    return finished
  }

  retryFailed(): void {
    for (const job of [...this.items.values()])
      if (['error', 'interrupted'].includes(job.state) && resumable(job)) this.resume(job.id).catch(() => {})
  }

  setPriority(id: string, priority: string): void {
    const job = this.items.get(id)
    if (!job || !Object.hasOwn(PRIORITY, priority)) return
    job.priority = PRIORITY[priority] as number
    this.emit(job, true)
    this.pump()
  }

  /** moves a waiting job up (-1) or down (+1) among the waiting jobs */
  move(id: string, delta: number): void {
    const waiting = [...this.items.values()]
      .filter(job => PENDING.includes(job.state))
      .sort((a, b) => a.order - b.order)
    const i = waiting.findIndex(job => job.id === id)
    const [a, b] = [waiting[i], waiting[i + Math.sign(delta)]]
    if (i < 0 || !a || !b) return
    ;[a.order, b.order] = [b.order, a.order]
    this.emit(a, true)
    this.emit(b, true)
  }

  /** removes the finished jobs from the list (all of them, or one) */
  clear(id?: string): void {
    for (const job of [...this.items.values()]) {
      const active = job.state === 'running' || PENDING.includes(job.state) || !!job.waiters?.length
      if ((!id || job.id === id) && !active) this.items.delete(job.id)
    }
    this.save(true)
  }

  /** what to do with a file that already exists (asked once per job when the answer applies to all) */
  async conflict(job: Job, info: object): Promise<ConflictAction | 'stop'> {
    if (job.policy) return job.policy
    if (!this.ask) return 'overwrite'
    const ask = this.ask
    job.asking = true
    this.emit(job, true)
    try {
      const answer = await new Promise<{ action: ConflictAction | 'stop'; all?: boolean }>((resolve, reject) => {
        job.abortAsk = () => resolve({ action: 'stop' })
        ask(job, info).then(resolve, reject)
      })
      if (answer.all && answer.action !== 'cancel' && answer.action !== 'stop') job.policy = answer.action
      return answer.action
    } finally {
      job.asking = false
      job.abortAsk = null
      this.emit(job, true)
    }
  }

  // ---- running ----

  private wait(job: Job): Promise<boolean> {
    return new Promise((resolve, reject) => (job.waiters ||= []).push({ resolve, reject }))
  }

  private settle(job: Job, error?: unknown): void {
    const waiting = job.waiters || []
    job.waiters = []
    for (const waiter of waiting) {
      if (error) waiter.reject(error)
      else waiter.resolve(job.state === 'done')
    }
  }

  /** the next job to start: the highest priority, then the order of the queue */
  private next(): Job | undefined {
    return [...this.items.values()]
      .filter(job => job.state === 'queued')
      .sort((a, b) => b.priority - a.priority || a.order - b.order)[0]
  }

  private pump(): void {
    let running = [...this.items.values()].filter(job => job.state === 'running').length
    for (let job = this.next(); running < this.limit && job; job = this.next(), running++) void this.execute(job)
  }

  private async execute(job: Job): Promise<void> {
    const resuming = !!job.plan
    Object.assign(job, { state: 'running', stop: null, error: undefined, started: Date.now(), base: job.done })
    job.firstStart ||= job.started
    this.emit(job, true)
    const failure = await this.attempt(job, resuming)
    this.emit(job, true)
    this.save(true)
    if (job.state !== 'paused') this.settle(job, failure)
    this.trim()
    this.pump()
  }

  /** runs the job; the error when it failed (a pause or a cancel is not one) */
  private async attempt(job: Job, resuming: boolean): Promise<unknown> {
    try {
      await this.runner(job, resuming)
      this.check(job)
      job.state = 'done'
    } catch (error) {
      return this.stopped(job, error)
    } finally {
      Object.assign(job, { stream: null, stop: null, asking: false, abortAsk: null })
      // time spent transferring (pauses and waiting in the queue excluded), and when it ended
      job.elapsed = (job.elapsed || 0) + (Date.now() - job.started)
      job.finished = Date.now()
    }
    return undefined
  }

  private stopped(job: Job, error: unknown): unknown {
    if (job.stop === 'pause') job.state = 'paused'
    else if (job.stop === 'cancel') job.state = 'cancelled'
    else {
      job.state = 'error'
      job.error = (error as Error).message
      return error
    }
    return undefined
  }

  /** the 50 last finished jobs are kept */
  private trim(): void {
    const finished = [...this.items.values()].filter(job => FINISHED.includes(job.state) && !job.waiters?.length)
    for (const old of finished.slice(0, -KEPT_FINISHED)) this.items.delete(old.id)
  }

  private interrupt(job: Job, why: 'pause' | 'cancel'): void {
    job.stop = why
    job.stream?.destroy(stopError(why))
    job.abortAsk?.()
    this.emit(job, true)
  }

  /** saved at most every 2 s, at once when `now` */
  private save(now = false): void {
    if (!this.file) return
    if (!now) {
      if (this.saving) return
      this.saving = setTimeout(() => this.save(true), 2000)
      this.saving.unref?.()
      return
    }
    if (this.saving) clearTimeout(this.saving)
    this.saving = null
    saveJobs(this.file, this.items.values())
  }
}

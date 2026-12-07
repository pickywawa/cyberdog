// When the long tasks end: a batch of transfers (from the first one started to the last one ended), a synchronization
// (from its start to its end). Pure: the notifications are shown by notify.ts.

/** the end of a batch of transfers: how many succeeded or failed, and when the batch started */
export interface BatchEnd {
  done: number
  failed: number
  started: number
}

/** the transfers queued or running together; the batch ends when none is left (paused or cancelled ones leave it) */
export class TransferBatch {
  private readonly active = new Set<string>()
  private started = 0
  private done = 0
  private failed = 0

  /** a transfer changed; -> the end of the batch when it was the last one */
  update(job: { id: string; state: string; firstStart?: number }, now: number): BatchEnd | null {
    if (job.state === 'queued' || job.state === 'running') {
      this.start(job.id, job.firstStart || now)
      return null
    }
    if (!this.active.delete(job.id)) return null
    if (job.state === 'done') this.done++
    else if (job.state === 'error' || job.state === 'interrupted') this.failed++
    return this.active.size ? null : this.end()
  }

  private start(id: string, at: number): void {
    if (!this.active.size && !this.done && !this.failed) this.started = at
    this.active.add(id)
  }

  /** the last transfer of the batch left it */
  private end(): BatchEnd | null {
    const end = { done: this.done, failed: this.failed, started: this.started }
    this.done = this.failed = 0
    return end.done || end.failed ? end : null
  }
}

/** the synchronizations running; -> those that just ended, with when they started */
export class SyncRuns {
  private readonly running = new Map<string, number>()

  update(pairs: ReadonlyArray<{ id: string; state: string }>, now: number): Array<{ id: string; started: number }> {
    const ended: Array<{ id: string; started: number }> = []
    for (const pair of pairs) {
      const started = this.running.get(pair.id)
      if (pair.state === 'syncing') {
        if (started === undefined) this.running.set(pair.id, now)
      } else if (started !== undefined) {
        this.running.delete(pair.id)
        ended.push({ id: pair.id, started })
      }
    }
    return ended
  }
}

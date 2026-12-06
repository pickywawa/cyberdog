// The transfer queue (transfers.ts) and its engine (transfer-files.ts), with the question asked when a file already
// exists at the target.
import crypto from 'node:crypto'
import path from 'node:path'
import type { ConflictAction, ConflictAnswer, ConflictQuestion, TransferDirection } from '@shared/transfers/types'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import type { EndpointRef } from '../files/file-connections'
import { TransferEngine } from './transfer-files'
import type { Job } from './transfer-job'
import { Transfers } from './transfers'

const CONFLICT_ACTIONS: ConflictAction[] = ['overwrite', 'newer', 'size', 'resume', 'rename', 'skip', 'cancel']

export type ResolveEndpoint = (ref: EndpointRef) => Promise<FileAccess | null>

export interface TransferJob {
  id: string
  direction: TransferDirection
  plan?: Array<{ source: string; target: string; skipped?: boolean }>
}

export class TransferQueue {
  readonly transfers: Transfers
  private readonly engine: TransferEngine
  private readonly asks = new Map<string, (answer: ConflictAnswer) => void>()

  constructor(
    private readonly ctx: AppContext,
    resolve: ResolveEndpoint,
  ) {
    // the queue runs its jobs with the engine, which reports progress to the queue
    this.transfers = new Transfers(
      ctx.window.sendUntyped,
      path.join(ctx.app.getPath('userData'), 'transfers.json'),
      (job: Job, resuming: boolean) => this.engine.runJob(job, resuming),
    )
    this.engine = new TransferEngine(this.transfers, ref => resolve(ref))
    // a file already exists at the target: the window asks what to do (the answer can apply to the rest of the job)
    this.transfers.ask = (job, info) => this.askConflict(job, info)
    ctx.connections.onDrop = connId => this.transfers.cancelConnection(connId)
  }

  answer(id: string, answer: Partial<ConflictAnswer> | undefined): void {
    const resolve = this.asks.get(id)
    this.asks.delete(id)
    const action = CONFLICT_ACTIONS.includes(answer?.action as ConflictAction)
      ? (answer?.action as ConflictAction)
      : 'skip'
    resolve?.({ action, all: !!answer?.all })
  }

  /** The job as it is now (its plan says what was skipped or renamed). */
  job(id: string): TransferJob | undefined {
    return this.transfers.items.get(id) as TransferJob | undefined
  }

  /** The id of the job added last. */
  lastJobId(): string | undefined {
    return this.transfers.list().at(-1)?.id
  }

  private askConflict(job: TransferJob, info: object): Promise<ConflictAnswer> {
    return new Promise(resolve => {
      if (!this.ctx.window.current) return resolve({ action: 'skip' })
      const id = crypto.randomUUID()
      this.asks.set(id, resolve)
      const question = { id, job: job.id, direction: job.direction, ...info } as ConflictQuestion
      this.ctx.window.send('transfer:conflict', question)
    })
  }
}

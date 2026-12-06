// The transfer queue as the main process reports it: every job by id (the last 50 finished ones are kept), and the
// controls of a job (pause, resume, cancel, priority, order, clear).
import type { TransferPriority, TransferView } from '@shared/transfers/types'
import { markRaw, shallowReactive } from 'vue'
import { api } from '../../services/api'
import { toastError } from '../../ui/toast'
import { dropConflict } from './conflicts'
import { isQueued } from './transfer-format'

const jobs = shallowReactive(new Map<string, TransferView>())

const KEPT_FINISHED = 50

function keep(job: TransferView): void {
  jobs.set(job.id, markRaw(job))
  const finished = [...jobs.values()].filter(other => !isQueued(other))
  for (const old of finished.slice(0, -KEPT_FINISHED)) jobs.delete(old.id)
}

export function listenToTransfers(): void {
  api.on('transfer:update', job => {
    keep(job)
    if (!job.asking) dropConflict(job.id)
  })
  api.invoke('transfers:list').then(
    list => list.filter(job => !jobs.has(job.id)).forEach(keep),
    () => {},
  )
}

/** the transfers of a pane: of its connection, or of its server */
export const jobsOf = (connId: string | null, serverId: string | undefined): TransferView[] =>
  [...jobs.values()]
    .filter(job => (connId && job.connId === connId) || (serverId && job.serverIds?.includes(serverId)))
    .sort((a, b) => (a.order || 0) - (b.order || 0))

const call = (run: () => Promise<unknown>): Promise<unknown> => run().catch(toastError)

export const pauseJob = (job: TransferView) => call(() => api.invoke('transfers:pause', job.id))
export const resumeJob = (job: TransferView) => call(() => api.invoke('transfers:resume', job.id))
export const cancelJob = (job: TransferView) => call(() => api.invoke('transfers:cancel', job.id))
export const moveJob = (job: TransferView, delta: number) => call(() => api.invoke('transfers:move', job.id, delta))
export const setPriority = (job: TransferView, priority: TransferPriority) =>
  call(() => api.invoke('transfers:priority', job.id, priority))
export const startAll = () => call(() => api.invoke('transfers:start-all'))
export const retryFailed = () => call(() => api.invoke('transfers:retry-failed'))

export function pauseAll(list: TransferView[]): void {
  list.filter(job => job.state !== 'paused').forEach(job => void pauseJob(job))
}

/** removes finished transfers from the list */
export function clearJobs(list: TransferView[]): void {
  for (const job of list) {
    jobs.delete(job.id)
    void call(() => api.invoke('transfers:clear', job.id))
  }
}

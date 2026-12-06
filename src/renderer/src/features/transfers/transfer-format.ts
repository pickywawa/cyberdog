// How a transfer reads: its tab (queue, failed, done), its progress, its timing and the line under its name.
import type { TransferPriority, TransferView } from '@shared/transfers/types'
import { sizeOf } from '../explorer/file-format'

type Translate = (key: string, vars?: Record<string, unknown>) => string

export type TransferTab = 'queue' | 'failed' | 'done'
export const TABS: TransferTab[] = ['queue', 'failed', 'done']

const QUEUE_STATES = ['running', 'queued', 'paused']
const FAILED_STATES = ['error', 'cancelled', 'interrupted']

/** [priority, its number in the queue] */
export const PRIORITIES: ReadonlyArray<readonly [TransferPriority, number]> = [
  ['high', 1],
  ['normal', 0],
  ['low', -1],
]

export const priorityOf = (job: TransferView): TransferPriority =>
  PRIORITIES.find(([, n]) => n === (job.priority || 0))?.[0] ?? 'normal'

export const isQueued = (job: TransferView): boolean => QUEUE_STATES.includes(job.state)

export function tabOf(job: TransferView): TransferTab {
  if (isQueued(job)) return 'queue'
  return FAILED_STATES.includes(job.state) ? 'failed' : 'done'
}

export const isUpload = (job: TransferView): boolean => job.direction !== 'download'

export function percentOf(job: TransferView): number {
  if (job.total > 0) return Math.min(100, (job.done / job.total) * 100)
  return job.state === 'done' ? 100 : 0
}

/** 42 s, 3 min 05 s, 1 h 12 min */
export function durationText(ms: number): string {
  const s = Math.round((ms || 0) / 1000)
  if (s < 1) return '< 1 s'
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
  return `${Math.floor(s / 3600)} h ${String(Math.floor(s / 60) % 60).padStart(2, '0')} min`
}

export interface Clock {
  now: number
  t: Translate
  lang: string
}

const clockText = (ms: number, lang: string): string =>
  new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })

/** when it started and ended, and how long it took (time spent transferring) */
export function timingText(job: TransferView, { now, t, lang }: Clock): string {
  const start = job.firstStart || job.created
  if (!start) return ''
  if (job.state === 'running')
    return t('transfer.since', {
      time: clockText(start, lang),
      duration: durationText((job.elapsed || 0) + now - job.started),
    })
  if (!job.finished) return ''
  const end = clockText(job.finished, lang)
  return t('transfer.timing', { start: clockText(start, lang), end, duration: durationText(job.elapsed) })
}

function remainingText(seconds: number | null): string {
  if (seconds == null) return '…'
  return seconds < 60 ? `${Math.ceil(seconds)} s` : `${Math.ceil(seconds / 60)} min`
}

/** the line under the name: its state, or how far it is */
export function statusText(job: TransferView, clock: Clock): string {
  const { t } = clock
  if (job.asking) return t('transfer.asking')
  if (job.state === 'error') return [job.error, timingText(job, clock)].filter(Boolean).join(' · ')
  if (job.state !== 'running') {
    const skipped = job.skipped ? [t('transfer.skipped', { n: job.skipped })] : []
    return [t('transfer.' + job.state), ...skipped, timingText(job, clock)].filter(Boolean).join(' · ')
  }
  if (!job.scanned) return t('transfer.preparing')
  const left = t('transfer.remaining', { time: remainingText(job.remaining) })
  return `${sizeOf(job.done)} / ${sizeOf(job.total)} · ${sizeOf(job.speed)}/s · ${left} · ${timingText(job, clock)}`
}

/** the transfer the summary shows: the one asking, else the last running, else the next waiting, else the last */
export function headlineOf(jobs: TransferView[]): TransferView | undefined {
  return (
    jobs.find(job => job.asking) ??
    jobs.filter(job => job.state === 'running').at(-1) ??
    jobs.find(job => job.state === 'queued') ??
    jobs.at(-1)
  )
}

/** "42% · 3" while running (with the number running or waiting), the state otherwise */
export function summaryText(headline: TransferView, jobs: TransferView[], t: Translate): string {
  if (headline.asking) return '?'
  if (headline.state !== 'running') return t('transfer.' + headline.state)
  const active = jobs.filter(job => job.state === 'running' || job.state === 'queued').length
  return `${Math.round(percentOf(headline))}%${active > 1 ? ` · ${active}` : ''}`
}

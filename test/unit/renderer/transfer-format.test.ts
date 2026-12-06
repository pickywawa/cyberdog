import type { TransferView } from '@shared/transfers/types'
import { describe, expect, it } from 'vitest'
import {
  durationText,
  headlineOf,
  percentOf,
  priorityOf,
  statusText,
  summaryText,
  tabOf,
} from '../../../src/renderer/src/features/transfers/transfer-format'

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)
const clock = { now: 0, t, lang: 'en' }

const job = (id: string, extra: Partial<TransferView> = {}): TransferView => ({
  id,
  connId: 'c',
  direction: 'download',
  name: id,
  state: 'queued',
  done: 0,
  total: 0,
  started: 0,
  created: 0,
  elapsed: 0,
  scanned: true,
  serverIds: ['s'],
  priority: 0,
  order: 0,
  speed: 0,
  remaining: null,
  resumable: false,
  skipped: 0,
  ...extra,
})

describe('transfer format', () => {
  it('puts each state in its tab', () => {
    expect(tabOf(job('a', { state: 'paused' }))).toBe('queue')
    expect(tabOf(job('a', { state: 'interrupted' }))).toBe('failed')
    expect(tabOf(job('a', { state: 'done' }))).toBe('done')
  })

  it('reads the progress, the priority and the duration', () => {
    expect(percentOf(job('a', { done: 50, total: 200 }))).toBe(25)
    expect(percentOf(job('a', { state: 'done' }))).toBe(100)
    expect(priorityOf(job('a', { priority: -1 }))).toBe('low')
    expect(durationText(400)).toBe('< 1 s')
    expect(durationText(185_000)).toBe('3 min 05 s')
    expect(durationText(4_320_000)).toBe('1 h 12 min')
  })

  it('shows the transfer that matters most', () => {
    const running = job('run', { state: 'running', done: 1, total: 4 })
    const jobs = [job('wait'), running, job('old', { state: 'done' })]
    expect(headlineOf(jobs)).toBe(running)
    expect(headlineOf([...jobs, job('ask', { asking: true })])?.id).toBe('ask')
    expect(summaryText(running, jobs, t)).toBe('25% · 2')
  })

  it('tells the state of a stopped transfer', () => {
    expect(statusText(job('a', { asking: true }), clock)).toBe('transfer.asking')
    expect(statusText(job('a', { state: 'cancelled', skipped: 2 }), clock)).toBe(
      'transfer.cancelled · transfer.skipped {"n":2}',
    )
    expect(statusText(job('a', { state: 'error', error: 'denied' }), clock)).toBe('denied')
  })
})

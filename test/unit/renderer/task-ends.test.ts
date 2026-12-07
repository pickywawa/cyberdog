// The ends of the long tasks notified: a batch of transfers ends with its last transfer, a synchronization when it
// leaves the syncing state.
import { describe, expect, it } from 'vitest'
import { SyncRuns, TransferBatch } from '../../../src/renderer/src/features/notifications/task-ends'

describe('TransferBatch', () => {
  it('ends with the last transfer of the batch, counting the done and failed ones', () => {
    const batch = new TransferBatch()
    expect(batch.update({ id: 'a', state: 'running', firstStart: 1000 }, 1000)).toBeNull()
    expect(batch.update({ id: 'b', state: 'queued' }, 1500)).toBeNull()
    expect(batch.update({ id: 'a', state: 'done' }, 5000)).toBeNull()
    expect(batch.update({ id: 'b', state: 'error' }, 9000)).toEqual({ done: 1, failed: 1, started: 1000 })
  })

  it('does not count a cancelled or paused transfer, and ignores updates after the end', () => {
    const batch = new TransferBatch()
    batch.update({ id: 'a', state: 'running' }, 100)
    expect(batch.update({ id: 'a', state: 'cancelled' }, 200)).toBeNull()
    expect(batch.update({ id: 'a', state: 'done' }, 300)).toBeNull()
  })

  it('starts a new batch after the end of the previous one', () => {
    const batch = new TransferBatch()
    batch.update({ id: 'a', state: 'running' }, 100)
    batch.update({ id: 'a', state: 'done' }, 200)
    batch.update({ id: 'b', state: 'running' }, 5000)
    expect(batch.update({ id: 'b', state: 'done' }, 6000)).toEqual({ done: 1, failed: 0, started: 5000 })
  })
})

describe('SyncRuns', () => {
  it('reports a synchronization when it stops syncing, with when it started', () => {
    const runs = new SyncRuns()
    expect(runs.update([{ id: 'p', state: 'watching' }], 0)).toEqual([])
    expect(runs.update([{ id: 'p', state: 'syncing' }], 1000)).toEqual([])
    expect(runs.update([{ id: 'p', state: 'syncing' }], 2000)).toEqual([])
    expect(runs.update([{ id: 'p', state: 'watching' }], 30000)).toEqual([{ id: 'p', started: 1000 }])
    expect(runs.update([{ id: 'p', state: 'watching' }], 31000)).toEqual([])
  })
})

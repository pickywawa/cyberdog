// The database panel's state: discovery, the slots each view loads once, the login and the backup.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DbInstance } from '@shared/ops/types'

const calls: unknown[][] = []
const toasts: Array<[string, boolean]> = []
let answers: Record<string, unknown> = {}
let formAnswer: Record<string, unknown> | null = null

vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    invoke: async (channel: string, ...args: unknown[]) => {
      calls.push([channel, ...args])
      const answer = answers[channel]
      if (answer instanceof Error) throw answer
      return typeof answer === 'function' ? answer(...args) : answer
    },
  },
}))
vi.mock('../../../src/renderer/src/features/explorer/connection', () => ({ connectionId: async () => 'conn-1' }))
vi.mock('../../../src/renderer/src/features/explorer/file-operations', () => ({ downloadedToast: () => {} }))
vi.mock('../../../src/renderer/src/ui/dialogs/form', () => ({ formDialog: async () => formAnswer }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({
  toast: (text: string, error = false) => toasts.push([text, error]),
  toastError: (error: Error) => toasts.push([error.message, true]),
}))
vi.mock('../../../src/renderer/src/ui/errors', () => ({ errorText: (error: Error) => error.message }))

const store = await import('../../../src/renderer/src/features/databases/db-store')
const { overviewTiles } = await import('../../../src/renderer/src/features/databases/db-overview')

const base = { status: 'running', login: null } as const
const pg: DbInstance = { ...base, id: 'pg', engine: 'postgres', flavor: 'PostgreSQL', source: 'local', port: 5432 }
const redis: DbInstance = { ...base, id: 'rd', engine: 'redis', flavor: 'Redis', source: 'docker', container: 'cache' }
const session = () => ({ connection: {} }) as never

beforeEach(() => {
  calls.length = 0
  toasts.length = 0
  formAnswer = null
  answers = { 'db:discover': { instances: [pg, redis], sudo: 'nopass' }, 'db:login': true }
})

describe('discovery', () => {
  it('lists the instances, each with its state, and forgets a selection that is gone', async () => {
    const s = session()
    const state = store.databasesOf(s)
    store.selectInstance(s, 'old')
    await store.discover(s)
    expect(state.list.map(i => i.id)).toEqual(['pg', 'rd'])
    expect(Object.keys(state.instances)).toEqual(['pg', 'rd'])
    expect(state.sudo).toBe('nopass')
    expect(state.selected).toBeNull()
    expect(state.loaded).toBe(true)
  })

  it('keeps the error and stops loading when the discovery fails', async () => {
    answers['db:discover'] = new Error('no sudo')
    const s = session()
    await store.discover(s)
    expect(store.databasesOf(s)).toMatchObject({ error: 'no sudo', loaded: true, loading: false })
  })

  it('selects an instance on its overview', async () => {
    const s = session()
    await store.discover(s)
    store.setView(s, 'sql')
    store.selectInstance(s, 'rd')
    expect(store.selectedInstance(store.databasesOf(s))?.id).toBe('rd')
    expect(store.databasesOf(s).view).toBe('overview')
  })
})

describe('fill', () => {
  it('loads a slot once, again only when forced, and keeps the error', async () => {
    const slot = { value: null as number | null, busy: false, error: null as string | null }
    let n = 0
    await store.fill(slot, async () => ++n)
    await store.fill(slot, async () => ++n)
    expect(slot.value).toBe(1)
    await store.fill(slot, async () => ++n, true)
    expect(slot.value).toBe(2)
    await store.fill(
      slot,
      async () => {
        throw new Error('timeout')
      },
      true,
    )
    expect(slot).toMatchObject({ value: 2, error: 'timeout', busy: false })
    store.clearSlot(slot)
    expect(slot).toEqual({ value: null, busy: false, error: null })
  })
})

describe('login', () => {
  it('keeps the saved password when the field is left empty, then reads the instance again', async () => {
    const s = session()
    await store.discover(s)
    store.instanceStateOf(store.databasesOf(s), 'pg').sql.text = 'select 1'
    formAnswer = { user: 'app', pass: '', database: 'shop' }
    await store.editLogin(s, pg)
    expect(calls.find(call => call[0] === 'db:login')).toEqual([
      'db:login',
      'conn-1',
      'pg',
      { user: 'app', pass: '', database: 'shop', keepPass: true },
    ])
    expect(store.instanceStateOf(store.databasesOf(s), 'pg').sql.text).toBe('')
  })

  it('changes nothing when the login cannot be saved', async () => {
    answers['db:login'] = new Error('keychain locked')
    const s = session()
    await store.discover(s)
    calls.length = 0
    await store.forgetLogin(s, pg)
    expect(calls.map(call => call[0])).toEqual(['db:login'])
    expect(toasts).toEqual([['keychain locked', true]])
  })
})

describe('backup', () => {
  it('runs one backup at a time and offers the download', async () => {
    let finish: (value: unknown) => void = () => {}
    answers['db:backup'] = () => new Promise(resolve => (finish = resolve))
    const s = session()
    const running = store.backupDatabase(s, pg, 'shop')
    await store.backupDatabase(s, pg, 'other')
    expect(calls.filter(call => call[0] === 'db:backup')).toHaveLength(1)
    await vi.waitFor(() => expect(calls.some(call => call[0] === 'db:backup')).toBe(true))
    finish({ path: '/home/me/cyberdog-backups/shop.sql.gz', size: 2048 })
    await running
    const state = store.instanceStateOf(store.databasesOf(s), 'pg')
    expect(state).toMatchObject({ backingUp: null, backup: { size: 2048 } })
  })

  it('says why a backup failed', async () => {
    answers['db:backup'] = new Error('pg_dump: permission denied')
    const s = session()
    await store.backupDatabase(s, redis, null)
    expect(toasts.at(-1)?.[1]).toBe(true)
    expect(store.instanceStateOf(store.databasesOf(s), 'rd').backingUp).toBeNull()
  })
})

describe('overview tiles', () => {
  const reader = {
    t: (key: string, vars?: Record<string, unknown>) => key + (vars ? JSON.stringify(vars) : ''),
    lang: 'en',
  }

  it('reads Redis INFO', () => {
    const info = {
      redis_version: '7.2.4',
      connected_clients: '3',
      used_memory_human: '1.2M',
      maxmemory: '0',
      db0: 'keys=12,expires=0,avg_ttl=0',
      role: 'master',
      aof_enabled: '1',
    }
    const tiles = overviewTiles(redis, { info }, reader)
    const byLabel = Object.fromEntries(tiles.map(tile => [tile.label, tile]))
    expect(byLabel['db.ov.version']?.value).toBe('7.2.4')
    expect(byLabel['db.ov.memory']?.sub).toBe('db.ov.nolimit')
    expect(byLabel['db.ov.keys']?.value).toBe('12')
    expect(byLabel['db.ov.saved']?.sub).toBe('AOF')
    expect(byLabel['db.ov.source']?.value).toBe('Docker · cache')
  })

  it('reads the PostgreSQL overview query', () => {
    const results = [
      {
        columns: ['version', 'connections', 'max_connections', 'size', 'cache_hit', 'login', 'superuser'],
        rows: [['PostgreSQL 16.2', '4', '100', '1048576', '99.1', 'postgres', 't']],
      },
    ]
    const tiles = overviewTiles(pg, { results } as never, reader)
    const byLabel = Object.fromEntries(tiles.map(tile => [tile.label, tile]))
    expect(byLabel['db.ov.version']?.value).toBe('PostgreSQL 16.2')
    expect(byLabel['db.ov.size']?.value).toBe('1.0 MB')
    expect(byLabel['db.ov.cache']?.value).toBe('99.1 %')
    expect(byLabel['db.ov.login']?.sub).toBe('db.ov.superuser')
    expect(byLabel['db.ov.uptime']?.value).toBeNull()
    expect(byLabel['db.ov.source']?.value).toBe('db.service · :5432')
  })
})

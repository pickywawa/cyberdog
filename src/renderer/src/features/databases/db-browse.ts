// What each view loads, and the read-only browser: databases → tables → rows (100 a page) or structure; for Redis,
// the keys of a database (SCAN, a few rounds) and the value of one.
import type { DbInstance, DbResult, RedisKey, RedisValue } from '@shared/ops/types'
import { errorText } from '../../ui/errors'
import type { ServerSession } from '../server-tab/server-session'
import type { DbView, TableRef } from './db-format'
import type { DbOverview } from './db-overview'
import {
  clearSlot,
  databasesOf,
  dbOp,
  fill,
  instanceStateOf,
  selectedInstance,
  type DbActivity,
  type DbUsers,
  type InstanceState,
} from './db-store'

const PAGE = 100

interface Opened {
  session: ServerSession
  instance: DbInstance
  state: InstanceState
}

/** the instance open in the panel and its state */
export function openedOf(session: ServerSession): Opened | null {
  const panel = databasesOf(session)
  const instance = selectedInstance(panel)
  return instance ? { session, instance, state: instanceStateOf(panel, instance.id) } : null
}

const load = <T>({ session, instance }: Opened, op: string, args?: Record<string, unknown>) =>
  dbOp<T>(session, instance, op, args)

async function loadSqlData(opened: Opened): Promise<void> {
  const { state } = opened
  await fill(state.databases, () => load<DbResult>(opened, 'databases'))
  const db = state.data.db
  if (db) await fill(state.tables, () => load<DbResult>(opened, 'tables', { db }))
  if (state.data.table) await loadTable(opened)
}

const loadOverview = (opened: Opened) => fill(opened.state.overview, () => load<DbOverview>(opened, 'overview'))

async function loadRedisData(opened: Opened): Promise<void> {
  await loadOverview(opened)
  if (!opened.state.redis.loaded) await loadRedisKeys(opened.session, true)
}

const redis = (opened: Opened): boolean => opened.instance.engine === 'redis'

/** what each view needs (once; the sessions each time) */
const LOADERS: Record<DbView, (opened: Opened) => Promise<void>> = {
  overview: loadOverview,
  data: opened => (redis(opened) ? loadRedisData(opened) : loadSqlData(opened)),
  sql: opened =>
    redis(opened) ? loadOverview(opened) : fill(opened.state.databases, () => load<DbResult>(opened, 'databases')),
  activity: opened => loadActivity(opened.session),
  users: opened => fill(opened.state.users, () => load<DbUsers>(opened, 'users')),
  logs: () => Promise.resolve(),
}

export async function loadView(session: ServerSession): Promise<void> {
  const opened = openedOf(session)
  if (opened?.instance.status === 'running') await LOADERS[databasesOf(session).view](opened)
}

/** the sessions (polled while the view is shown) */
export async function loadActivity(session: ServerSession): Promise<void> {
  const opened = openedOf(session)
  if (opened) await fill(opened.state.activity, () => load<DbActivity>(opened, 'activity'), true)
}

export async function loadTable(opened: Opened): Promise<void> {
  const { data } = opened.state
  if (!data.table || !data.db) return
  const key = data.tableTab === 'structure' ? 'columns' : 'preview'
  const args = { db: data.db, schema: data.table.schema, table: data.table.name, limit: PAGE, offset: data.page * PAGE }
  await fill(opened.state[key], () => load<DbResult>(opened, key, args))
}

/** the list of databases, a database (its tables), or a table */
export function browseTo(session: ServerSession, db: string | null, table: TableRef | null = null): void {
  const opened = openedOf(session)
  if (!opened) return
  const { state } = opened
  if (db !== state.data.db) clearSlot(state.tables)
  Object.assign(state.data, { db, table, page: 0, tableTab: 'data' })
  clearSlot(state.preview)
  clearSlot(state.columns)
  void loadView(session)
}

export function showTablePart(session: ServerSession, part: 'data' | 'structure'): void {
  const opened = openedOf(session)
  if (!opened) return
  opened.state.data.tableTab = part
  void loadTable(opened)
}

export function turnPage(session: ServerSession, step: number): void {
  const opened = openedOf(session)
  if (!opened) return
  opened.state.data.page = Math.max(0, opened.state.data.page + step)
  clearSlot(opened.state.preview)
  void loadTable(opened)
}

/** SCAN may return few keys per call: a few rounds, until 200 keys or the end */
async function scanKeys(opened: Opened, cursor: string): Promise<{ keys: RedisKey[]; cursor: string }> {
  const { redis } = opened.state
  const keys: RedisKey[] = []
  let next = cursor
  for (let round = 0; round < 20; round++) {
    const page = await load<{ keys: RedisKey[]; cursor: string }>(opened, 'keys', {
      db: redis.db,
      pattern: redis.pattern,
      cursor: next,
      count: 500,
    })
    keys.push(...page.keys)
    next = String(page.cursor)
    if (next === '0' || redis.keys.length + keys.length >= 200) break
  }
  return { keys, cursor: next }
}

export async function loadRedisKeys(session: ServerSession, reset: boolean): Promise<void> {
  const opened = openedOf(session)
  if (!opened) return
  const { redis } = opened.state
  if (reset) Object.assign(redis, { keys: [], cursor: '0' })
  redis.busy = true
  try {
    const page = await scanKeys(opened, redis.cursor)
    Object.assign(redis, { keys: [...redis.keys, ...page.keys], cursor: page.cursor, error: null })
  } catch (error) {
    redis.error = errorText(error)
  }
  Object.assign(redis, { busy: false, loaded: true })
}

export function searchRedis(session: ServerSession, change: { db?: string; pattern?: string }): void {
  const opened = openedOf(session)
  if (!opened) return
  Object.assign(opened.state.redis, change)
  void loadRedisKeys(session, true)
}

export async function openRedisKey(session: ServerSession, key: string | null): Promise<void> {
  const opened = openedOf(session)
  if (!opened) return
  const { redis } = opened.state
  redis.key = key == null ? null : { key, data: null, error: null }
  if (key == null) return
  const shown = redis.key
  try {
    const data = await load<RedisValue>(opened, 'key', { db: redis.db, key })
    if (shown) shown.data = data
  } catch (error) {
    if (shown) shown.error = errorText(error)
  }
}

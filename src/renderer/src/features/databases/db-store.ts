// The databases of a server tab: the instances found (services, processes, containers), the one open and its view,
// and what each view loaded (kept while the tab is open, dropped on refresh or when the login changes).
import type { DbInstance, DbResult, RedisClient, RedisKey, RedisValue } from '@shared/ops/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import type { Payload } from '@shared/workspace/types'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast, toastError } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { downloadedToast } from '../explorer/file-operations'
import { sizeOf } from '../explorer/file-format'
import { perSession } from '../server-views/session-state'
import type { ServerSession } from '../server-tab/server-session'
import type { DbView, TableRef } from './db-format'
import type { DbOverview } from './db-overview'

/** something a view loads: its value once there, or the error */
export interface Slot<T> {
  value: T | null
  busy: boolean
  error: string | null
}

const slot = <T>(): Slot<T> => ({ value: null, busy: false, error: null })

export interface DbActivity extends Partial<DbResult> {
  clients?: RedisClient[]
}

export interface DbUsers extends Partial<DbResult> {
  /** Redis: the lines of ACL LIST */
  users?: string[]
}

export interface InstanceState {
  overview: Slot<DbOverview>
  databases: Slot<DbResult>
  tables: Slot<DbResult>
  preview: Slot<DbResult>
  columns: Slot<DbResult>
  activity: Slot<DbActivity>
  users: Slot<DbUsers>
  data: { db: string | null; table: TableRef | null; tableTab: 'data' | 'structure'; page: number; query: string }
  sql: { text: string; db: string; readOnly: boolean; results: DbResult | null; error: string | null; running: boolean }
  redis: {
    db: string
    pattern: string
    keys: RedisKey[]
    cursor: string
    busy: boolean
    loaded: boolean
    error: string | null
    key: { key: string; data: RedisValue | null; error: string | null } | null
  }
  user: { name: string; host: string | null; data: DbResult | null; error: string | null } | null
  backup: { path: string; size: number } | null
  /** the database being backed up ('*' for the whole instance) */
  backingUp: string | null
}

export interface DatabasesState {
  loaded: boolean
  loading: boolean
  error: string | null
  list: DbInstance[]
  /** sudo on the server: 'nopass', 'pass' or 'no' */
  sudo: string
  selected: string | null
  view: DbView
  instances: Record<string, InstanceState>
}

export const databasesOf = perSession<DatabasesState>(() => ({
  loaded: false,
  loading: false,
  error: null,
  list: [],
  sudo: 'no',
  selected: null,
  view: 'overview',
  instances: {},
}))

const newInstanceState = (): InstanceState => ({
  overview: slot(),
  databases: slot(),
  tables: slot(),
  preview: slot(),
  columns: slot(),
  activity: slot(),
  users: slot(),
  data: { db: null, table: null, tableTab: 'data', page: 0, query: '' },
  sql: { text: '', db: '', readOnly: true, results: null, error: null, running: false },
  redis: { db: '0', pattern: '*', keys: [], cursor: '0', busy: false, loaded: false, error: null, key: null },
  user: null,
  backup: null,
  backingUp: null,
})

export const selectedInstance = (state: DatabasesState): DbInstance | undefined =>
  state.list.find(instance => instance.id === state.selected)

export function instanceStateOf(state: DatabasesState, id: string): InstanceState {
  state.instances[id] ??= newInstanceState()
  return state.instances[id]
}

/** an operation of the panel on the instance (overview, tables, keys, kill…) */
export async function dbOp<T>(session: ServerSession, instance: DbInstance, op: string, args?: Payload): Promise<T> {
  const id = await connectionId(session.connection)
  return (await api.invoke('db:op', id, instance.id, op, args)) as T
}

/** loads a slot once (again after it was emptied) */
export async function fill<T>(target: Slot<T>, load: () => Promise<T>, force = false): Promise<void> {
  if (target.busy || (target.value && !force)) return
  target.busy = true
  try {
    target.value = await load()
    target.error = null
  } catch (error) {
    target.error = errorText(error)
  }
  target.busy = false
}

export const clearSlot = (target: Slot<unknown>): void => void Object.assign(target, slot())

export async function discover(session: ServerSession): Promise<void> {
  const state = databasesOf(session)
  if (state.loading) return
  state.loading = true
  try {
    const found = await api.invoke('db:discover', await connectionId(session.connection))
    Object.assign(state, { list: found.instances, sudo: found.sudo, error: null })
    // each instance has its state from the start: the views only read it
    for (const instance of found.instances) instanceStateOf(state, instance.id)
    if (state.selected && !selectedInstance(state)) state.selected = null
  } catch (error) {
    state.error = errorText(error)
  }
  Object.assign(state, { loaded: true, loading: false })
}

/** everything is asked again (the instances, then what the view shows) */
export function refreshDatabases(session: ServerSession): void {
  Object.assign(databasesOf(session), { instances: {}, loaded: false })
  void discover(session)
}

export function selectInstance(session: ServerSession, id: string | null): void {
  Object.assign(databasesOf(session), { selected: id, view: 'overview' })
}

/** the database, the text or read-only of the editor */
export const setSqlOption = (state: InstanceState, change: Partial<InstanceState['sql']>): void =>
  void Object.assign(state.sql, change)

/** the search in the tables of a database */
export const setTableQuery = (state: InstanceState, query: string): void => void (state.data.query = query)

export const setView = (session: ServerSession, view: DbView): void => void (databasesOf(session).view = view)

/** a login saved or forgotten: the instance is read again with it */
async function relogin(session: ServerSession, instance: DbInstance, login: Parameters<typeof saveLogin>[2]) {
  if (!(await saveLogin(session, instance, login))) return
  databasesOf(session).instances[instance.id] = newInstanceState()
  await discover(session)
}

async function saveLogin(
  session: ServerSession,
  instance: DbInstance,
  login: { user: string; pass?: string; database?: string; keepPass?: boolean } | null,
) {
  try {
    await api.invoke('db:login', await connectionId(session.connection), instance.id, login)
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

export async function editLogin(session: ServerSession, instance: DbInstance): Promise<void> {
  const login = instance.login
  const values = await formDialog(
    t('db.login.title'),
    [
      { name: 'user', label: t('db.login.user'), value: login?.user ?? (instance.engine === 'redis' ? 'default' : '') },
      {
        name: 'pass',
        label: t('db.login.pass'),
        type: 'password',
        placeholder: login?.hasPass ? t('db.login.unchanged') : '',
      },
      ...(instance.engine === 'postgres'
        ? [{ name: 'database', label: t('db.login.database'), value: login?.database ?? '', placeholder: 'postgres' }]
        : []),
    ],
    t('btn.save'),
  )
  if (!values) return
  const pass = String(values.pass ?? '')
  const database = values.database == null ? undefined : String(values.database)
  await relogin(session, instance, { user: String(values.user), pass, database, keepPass: !pass })
}

export const forgetLogin = (session: ServerSession, instance: DbInstance): Promise<void> =>
  relogin(session, instance, null)

export async function downloadBackup(session: ServerSession, backup: { path: string }): Promise<void> {
  try {
    const saved = await api.invoke('sftp:download', await connectionId(session.connection), [backup.path])
    if (saved) downloadedToast(saved)
  } catch (error) {
    toastError(error)
  }
}

/** a dump of a database (or of the whole instance) in a file on the server, to download */
export async function backupDatabase(session: ServerSession, instance: DbInstance, db: string | null): Promise<void> {
  const state = instanceStateOf(databasesOf(session), instance.id)
  if (state.backingUp) return
  state.backingUp = db ?? '*'
  toast(t('db.backup.running', { name: db ?? instance.flavor }), false, 60000)
  try {
    const id = await connectionId(session.connection)
    const backup = await api.invoke('db:backup', id, instance.id, db)
    state.backup = backup
    const download = { label: t('db.backup.download'), run: () => void downloadBackup(session, backup) }
    toast(t('db.backup.done', { size: sizeOf(backup.size) }), false, 10000, download)
  } catch (error) {
    toast(t('db.backup.failed', { error: errorText(error) }), true, 8000)
  }
  state.backingUp = null
}

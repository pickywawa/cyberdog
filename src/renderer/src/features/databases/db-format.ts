// How the databases panel reads: the views of an engine, an instance's place and login, numbers and durations,
// rows of results (by column name), CSV, the database to start the editor in.
import type { DbCell, DbEngine, DbInstance, DbTable } from '@shared/ops/types'
import type { Translate } from '../../i18n'
import * as dbCommon from '@shared/databases/common'
import * as sqlModel from '@shared/databases/sql'
import { uptimeText } from '../dashboard/health'

export type DbView = 'overview' | 'data' | 'sql' | 'activity' | 'users' | 'logs'
type DbKind = 'sql' | 'redis'

/** [view, icon] by kind of engine */
export const DB_VIEWS: Record<DbKind, ReadonlyArray<readonly [DbView, string]>> = {
  sql: [
    ['overview', 'activity'],
    ['data', 'grid'],
    ['sql', 'file-code'],
    ['activity', 'processes'],
    ['users', 'user'],
    ['logs', 'scroll'],
  ],
  redis: [
    ['overview', 'activity'],
    ['data', 'key'],
    ['sql', 'terminal'],
    ['activity', 'processes'],
    ['users', 'user'],
    ['logs', 'scroll'],
  ],
}

export const ENGINE_ICONS: Record<DbEngine, string> = { postgres: 'database', mysql: 'database', redis: 'zap' }

export const dbKind = (instance: DbInstance): DbKind => (instance.engine === 'redis' ? 'redis' : 'sql')

/** the name of a view: Redis has keys and commands rather than tables and SQL */
export const viewKey = (view: DbView, instance: DbInstance): string =>
  'db.view.' + view + (instance.engine === 'redis' ? '_redis' : '')

export const instanceTitle = (instance: DbInstance): string =>
  `${instance.flavor}${instance.version ? ' ' + instance.version : ''}`

/** how Cyberdog connects to it: the login saved, the container, the local account or the admin account */
export function authText(sudo: string, instance: DbInstance, t: Translate): string {
  if (instance.login) return t('db.auth.login', { user: instance.login.user })
  if (instance.source === 'docker') return t('db.auth.container')
  if (instance.engine === 'redis') return t('db.auth.none')
  if (sudo === 'no') return t('db.auth.account')
  return t(instance.engine === 'postgres' ? 'db.auth.peer' : 'db.auth.socket')
}

export function whereText(instance: DbInstance, t: Translate): string {
  const where =
    instance.source === 'docker'
      ? t('db.in_container', { name: instance.container })
      : t('db.on_port', { port: instance.port }) + (instance.cluster ? ' · ' + instance.cluster : '')
  return where + (instance.image ? ' · ' + instance.image : '')
}

/** running first, then services before containers, then by name */
export function sortInstances(list: readonly DbInstance[]): DbInstance[] {
  const order = (instance: DbInstance) => (instance.status === 'running' ? 0 : 1)
  return [...list].sort(
    (a, b) => order(a) - order(b) || a.source.localeCompare(b.source) || a.flavor.localeCompare(b.flavor),
  )
}

export const durationText = (seconds: number, t: Translate): string =>
  seconds < 60 ? `${Math.round(seconds)} s` : uptimeText(seconds, t)

export const numberText = (value: unknown, lang?: string): string =>
  value == null || value === '' ? '—' : Number(value).toLocaleString(lang)

/** a cell of a row, by the name of its column */
export function cellOf(table: Pick<DbTable, 'columns'>, row: readonly DbCell[], column: string): DbCell {
  const index = table.columns?.indexOf(column) ?? -1
  return index < 0 ? null : (row[index] ?? null)
}

/** the first row as { column: value } */
export const firstRow = (table: DbTable | undefined): Record<string, DbCell> =>
  table?.columns ? Object.fromEntries(table.columns.map((column, i) => [column, table.rows[0]?.[i] ?? null])) : {}

const csvCell = (value: DbCell): string => {
  if (value == null) return ''
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export const csvOf = (columns: readonly string[], rows: ReadonlyArray<readonly DbCell[]>): string =>
  [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\n')

/** PostgreSQL booleans shown as ✓ (structure, rights) */
export function checkMarks(rows: ReadonlyArray<readonly DbCell[]>, falsy = ['f']): DbCell[][] {
  const mark = (value: DbCell): DbCell => {
    if (value === 't' || value === '1') return '✓'
    return falsy.includes(value ?? '') ? '' : value
  }
  return rows.map(row => row.map(mark))
}

export interface TableRef {
  schema: string
  name: string
}

/** schema.table, without the default schema */
export const tableLabel = (table: TableRef, db: string): string =>
  (table.schema && table.schema !== 'public' && table.schema !== db ? table.schema + '.' : '') + table.name

export const tableIdent = (engine: DbEngine, table: TableRef): string =>
  engine === 'postgres' ? `${sqlModel.pgId(table.schema)}.${sqlModel.pgId(table.name)}` : sqlModel.myId(table.name)

/** the database the editor starts in: the login's, the container's, else the first that is not a system one */
export function defaultDatabase(instance: DbInstance, names: readonly string[]): string {
  if (instance.login?.database) return instance.login.database
  const own = instance.database && names.includes(instance.database) ? instance.database : null
  if (instance.engine === 'postgres')
    return (instance.source === 'docker' && own) || names.find(name => name !== 'postgres') || 'postgres'
  return own || names.find(name => !dbCommon.SYSTEM_DBS.mysql.includes(name)) || ''
}

/** a session: working (long: warn), idle in a transaction (warn), or idle */
export function sessionLevel(engine: DbEngine, state: string, seconds: number): 'ok' | 'warn' | 'idle' {
  if (isActiveSession(engine, state)) return seconds > 60 ? 'warn' : 'ok'
  return /idle in transaction/.test(state) ? 'warn' : 'idle'
}

export const isActiveSession = (engine: DbEngine, state: string): boolean =>
  engine === 'postgres' ? state === 'active' : state !== 'Sleep' && state !== 'Daemon'

/** Redis replies [field, value, field, value…] as rows */
export function pairsOf(values: unknown): string[][] {
  const list = Array.isArray(values) ? values.map(String) : []
  const rows: string[][] = []
  for (let i = 0; i + 1 < list.length; i += 2) rows.push([list[i] ?? '', list[i + 1] ?? ''])
  return rows
}

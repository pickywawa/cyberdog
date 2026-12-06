// What changes something: running a script (read-only by default, writes confirmed), ending a session, and the
// rights of a user.
import type { DbInstance, DbResult } from '@shared/ops/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as redisModel from '@shared/databases/redis'
import * as sqlModel from '@shared/databases/sql'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast, toastError } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { loadActivity, openedOf } from './db-browse'
import { clearSlot, dbOp, setView, type InstanceState } from './db-store'

/** the statements (or Redis commands) of the script that write */
function writesIn(instance: DbInstance, text: string): number {
  try {
    if (instance.engine === 'redis')
      return redisModel.redisLines(text).filter(line => !redisModel.isReadRedis(line)).length
    return sqlModel.splitSql(text, instance.engine).filter(statement => !sqlModel.isReadSql(statement, instance.engine))
      .length
  } catch {
    return 0
  }
}

/** what was changed may show in the other views */
function forgetLoaded(state: InstanceState): void {
  for (const key of ['databases', 'tables', 'preview', 'columns', 'overview'] as const) clearSlot(state[key])
}

/** runs the script (or the part selected); writes are asked first when read-only is off */
export async function runScript(session: ServerSession, text: string): Promise<void> {
  const opened = openedOf(session)
  if (!opened || opened.state.sql.running || !text.trim()) return
  const { instance, state } = opened
  const { sql } = state
  const writes = sql.readOnly ? 0 : writesIn(instance, text)
  const message = t('db.confirm_write', { n: writes })
  if (writes && !(await confirmChoice(t('db.run'), message, t('db.run'), t('btn.cancel')))) return
  Object.assign(sql, { running: true, error: null })
  try {
    const id = await connectionId(session.connection)
    sql.results = await api.invoke('db:run', id, instance.id, text, { db: sql.db, readOnly: sql.readOnly })
  } catch (error) {
    Object.assign(sql, { results: null, error: errorText(error) })
  }
  sql.running = false
  if (!sql.readOnly) forgetLoaded(state)
}

/** the editor on that database, optionally with a query in it */
export function openEditorOn(session: ServerSession, db: string, text?: string): void {
  const opened = openedOf(session)
  if (!opened) return
  opened.state.sql.db = db
  if (text != null) opened.state.sql.text = text
  setView(session, 'sql')
}

/** cancels the query of a session (hard: ends the session, or disconnects the Redis client) */
export async function endSession(session: ServerSession, pid: string, hard: boolean, label: string): Promise<void> {
  const opened = openedOf(session)
  if (!opened) return
  const message = t(hard ? 'db.confirm_kill' : 'db.confirm_cancel', { name: label })
  const action = t(hard ? 'db.kill' : 'db.cancel')
  if (!(await confirmChoice(action, message, action, t('btn.cancel')))) return
  try {
    await dbOp(session, opened.instance, 'kill', { pid, hard })
    toast(t('db.killed', { name: label }))
  } catch (error) {
    toastError(error)
  }
  await loadActivity(session)
}

/** the rights of a user (PostgreSQL: on the database browsed or used in the editor) */
export async function openUser(session: ServerSession, name: string | null, host: string | null = null) {
  const opened = openedOf(session)
  if (!opened) return
  const { state, instance } = opened
  state.user = name == null ? null : { name, host, data: null, error: null }
  const user = state.user
  if (!user) return
  const db = instance.engine === 'postgres' ? state.data.db || state.sql.db || undefined : undefined
  try {
    user.data = await dbOp<DbResult>(session, instance, 'grants', { user: name, host, db })
  } catch (error) {
    user.error = errorText(error)
  }
}

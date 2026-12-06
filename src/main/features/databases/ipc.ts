// The database panel: instances found on the server, their views, the SQL / command editor, backups and logs.
import { posix } from 'node:path'
import type { DbLogSource, DbResult, DbRunOptions } from '@shared/ops/types'
import type { Payload } from '@shared/workspace/types'
import * as clientModel from '../../../shared/databases/clients'
import * as queryModel from '../../../shared/databases/queries'
import * as redisModel from '../../../shared/databases/redis'
import * as sqlModel from '../../../shared/databases/sql'
import type { AppContext } from '../../core/app-context'
import type { Translate } from '../../core/i18n'
import { handle } from '../../core/ipc'
import { sudoOf } from '../../core/privilege'
import { exec, quote } from '../../core/shell'
import { DbClient, type DbTarget } from './db-client'
import { redisView } from './redis-views'

type Args = Record<string, unknown> & { db?: string; schema?: string; table?: string; user?: string; host?: string }

const MAX_SCRIPT = 1e6
const MAX_ROWS = 1000
const BACKUP_DIR = '"$HOME/cyberdog-backups"'
const PARSE_ERRORS: Record<string, string> = { 'psql-meta': 'db.err.psql_meta', 'mysql-meta': 'db.err.mysql_meta' }

/** The SQL views: they only read; stopping a session is the one change, asked for in the panel. */
async function sqlView(target: DbTarget, op: string, a: Args) {
  const Q = queryModel.queries(target.instance.engine)
  const builders: Record<string, () => string[]> = {
    overview: () => Q.overview(),
    databases: () => Q.databases(),
    tables: () => Q.tables(a.db),
    columns: () => Q.columns(a.db, a.schema, a.table),
    preview: () => Q.preview(a.db, a.schema, a.table, a as { limit?: number; offset?: number }),
    activity: () => Q.activity(),
    kill: () => Q.kill(a.pid, !!a.hard),
    users: () => Q.users(),
    grants: () => Q.grants(a.db, a.user, a.host),
  }
  const build = Object.hasOwn(builders, op) ? builders[op] : undefined
  if (!build) throw new Error('invalid operation')
  const inDatabase = target.instance.engine === 'postgres' || ['preview', 'columns', 'tables'].includes(op)
  const result = await target.client.sql(target, build(), {
    db: inDatabase ? a.db : undefined,
    readOnly: op !== 'kill',
  })
  if (result.error && op !== 'overview') throw new Error(result.error.message)
  return result
}

async function runRedis(target: DbTarget, t: Translate, text: string, o: DbRunOptions) {
  const lines = redisModel.redisLines(text) as string[]
  if (!lines.length) return { results: [] }
  const refused = o.readOnly !== false && lines.find(line => !redisModel.isReadRedis(line))
  if (refused) throw new Error(t('db.err.readonly_redis', { cmd: refused.split(/\s+/)[0] }))
  const started = Date.now()
  const parts = await target.client.redis(target, lines, { db: o.db })
  return { ms: Date.now() - started, results: lines.map((line, i) => ({ statement: line, text: parts[i] ?? '' })) }
}

function splitStatements(t: Translate, text: string, engine: string): string[] {
  try {
    return sqlModel.splitSql(text, engine) as string[]
  } catch (error) {
    throw new Error(t(PARSE_ERRORS[(error as Error).message] ?? 'db.err.parse'), { cause: error })
  }
}

/** The editor: read-only unless the user unlocked it; each statement gets its result. */
async function runScript(target: DbTarget, t: Translate, text: unknown, o: DbRunOptions) {
  const { engine } = target.instance
  if (typeof text !== 'string' || text.length > MAX_SCRIPT) throw new Error('invalid script')
  if (engine === 'redis') return runRedis(target, t, text, o)
  const statements = splitStatements(t, text, engine)
  if (!statements.length) return { results: [] }
  const refused = o.readOnly !== false && statements.find(s => !sqlModel.isReadSql(s, engine))
  if (refused) throw new Error(t('db.err.readonly', { word: sqlModel.firstWord(refused, engine).toUpperCase() }))
  const started = Date.now()
  const result = await target.client.sql(target, statements, {
    db: o.db || undefined,
    readOnly: o.readOnly !== false,
    maxRows: MAX_ROWS,
  })
  return { ...result, ms: Date.now() - started }
}

/** A compressed dump in ~/cyberdog-backups on the server, downloaded from the panel if wanted. */
async function backup(target: DbTarget, db: unknown) {
  const { client, connection, instance } = target
  if (instance.engine !== 'redis' && (typeof db !== 'string' || !db)) throw new Error('invalid database')
  const name = clientModel.backupName(instance, db as string | undefined)
  const file = `"$HOME/cyberdog-backups/"${quote(name)}`
  const result = await client.run(target, {
    tool: 'dump',
    db: db as string,
    timeout: 3600e3,
    max: 1e5,
    wrapCmd: cmd =>
      `mkdir -p ${BACKUP_DIR} && chmod 700 ${BACKUP_DIR} && { ${cmd}; echo "@@RC $?" >&2; } | gzip -c > ${file}; ` +
      `s=$(wc -c < ${file}); echo "$HOME/cyberdog-backups/${name} $s"`,
  })
  if (/@@RC (\d+)/.exec(result.err)?.[1] !== '0') {
    await exec(connection.client, `rm -f ${file}`).catch(() => {})
    throw client.fail(instance, result)
  }
  const [, path, size] = /^(\/.*) (\d+)\s*$/m.exec(result.out.trim()) || []
  if (!path) throw new Error(result.out.trim() || 'backup failed')
  return { path, size: Number(size) }
}

const resolveIn = (dir: string | undefined, file: string) =>
  file.startsWith('/') ? file : posix.join(dir || '/', file)

async function redisLogFile(target: DbTarget): Promise<string | undefined> {
  const replies = await target.client.redis(target, redisModel.REDIS.logInfo())
  const [logfile, dir] = replies.map(text => redisModel.parseRedis(text))
  const name = Array.isArray(logfile) ? (logfile[1] as string) : ''
  return name ? resolveIn(Array.isArray(dir) ? (dir[1] as string) : '', name) : undefined
}

async function mysqlLogFile(target: DbTarget): Promise<string | undefined> {
  const result = await target.client.sql(target, queryModel.queries('mysql').logInfo())
  const [logError, datadir] = result.results[0]?.rows[0] || []
  return logError && logError !== 'stderr' ? resolveIn(datadir ?? undefined, logError.replace(/^\.\//, '')) : undefined
}

/** PostgreSQL's logging collector: the latest file of its log folder (read with sudo). */
async function postgresLogFile(target: DbTarget, sudo: boolean): Promise<string | undefined> {
  const result = await target.client.sql(target, queryModel.queries('postgres').logInfo())
  const [collector, dir, data] = result.results[0]?.rows[0] || []
  if (collector !== 'on' || !dir) return undefined
  const list = `ls -1t ${quote(resolveIn(data ?? undefined, dir))}/*.log 2>/dev/null | head -1`
  const privilege = sudo ? sudoOf(target.connection) : undefined
  const command = `${privilege ? privilege.prefix + ' ' : ''}sh -c ${quote(list)}`
  const latest = (await exec(target.connection.client, command, { input: privilege?.input })).out
  const file = latest.trim().split('\n').pop()
  return file?.startsWith('/') ? file : undefined
}

/** Where the server writes its log file, when it says so. */
function logFile(target: DbTarget, sudo: boolean): Promise<string | undefined> {
  const { engine } = target.instance
  if (engine === 'redis') return redisLogFile(target)
  if (engine === 'mysql') return mysqlLogFile(target)
  if (engine === 'postgres') return postgresLogFile(target, sudo)
  return Promise.resolve(undefined)
}

/** A file (read with sudo), the systemd journal, or docker logs. */
async function logSource(target: DbTarget, t: Translate): Promise<DbLogSource> {
  const { connection, instance } = target
  if (instance.source === 'docker') return { kind: 'docker', id: instance.container as string }
  const sudo = connection.dbSudo !== 'no'
  const file = (instance.logFile as string | undefined) || (await logFile(target, sudo).catch(() => undefined))
  if (file) return { kind: 'file', path: file, sudo }
  if (instance.unit) return { kind: 'journal', unit: instance.unit as string, sudo }
  throw new Error(t('db.err.nolog'))
}

export function registerDatabases(ctx: AppContext): void {
  const { t } = ctx
  const client = new DbClient(ctx)
  const target = (connId: string, instanceId: string): DbTarget => {
    const connection = ctx.connections.shell(connId)
    return { client, connection, instance: client.instance(connection, instanceId) }
  }
  handle('db:discover', connId => client.discover(ctx.connections.shell(connId)))
  handle('db:login', (connId, instanceId, login) =>
    client.logins.set(ctx.connections.shell(connId).server?.id ?? '', instanceId, login),
  )
  handle('db:op', (connId, instanceId, op, a = {}) => {
    const one = target(connId, instanceId)
    return (
      one.instance.engine === 'redis' ? redisView(one, op, a as Args) : sqlView(one, op, a as Args)
    ) as Promise<Payload>
  })
  handle(
    'db:run',
    (connId, instanceId, text, options = {}) =>
      runScript(target(connId, instanceId), t, text, options) as Promise<DbResult>,
  )
  handle('db:backup', (connId, instanceId, db) => backup(target(connId, instanceId), db))
  handle('db:log', (connId, instanceId) => logSource(target(connId, instanceId), t))
}

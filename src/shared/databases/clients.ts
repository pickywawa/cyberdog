// The command lines of the database clients. The caller writes on stdin [the sudo password line] [the database
// password line] then the data: a small `sh` wrapper reads the password and exports it (PGPASSWORD, MYSQL_PWD,
// REDISCLI_AUTH) before starting the client, so that it never shows in a command line.
import type { DbEngine } from '../ops/types'
import { CONTAINER, NAME, NULL, check, q } from './common'

/** the instance a command talks to */
export interface ClientInstance {
  engine: DbEngine
  source: 'local' | 'docker'
  port?: number | null
  container?: string
}

export interface ClientConnection {
  inst: ClientInstance
  /** the saved login; none: the server's administrator account (peer / unix_socket authentication) */
  creds?: { user?: string; database?: string } | null
  sudo?: 'nopass' | 'pass' | 'no' | string
  dockerSudo?: boolean
}

/** 'client' runs statements, 'dump' writes a backup */
export interface CommandOptions {
  tool?: 'client' | 'dump' | string
  db?: string | null
}

const PASSWORD_ENV: Record<DbEngine, string> = { postgres: 'PGPASSWORD', mysql: 'MYSQL_PWD', redis: 'REDISCLI_AUTH' }
const MYSQL_BIN =
  'M=$(command -v mariadb || command -v mysql) || { echo "mysql client not found" >&2; exit 127; }; exec "$M"'
const MYSQL_DUMP =
  'M=$(command -v mariadb-dump || command -v mysqldump) || { echo "mysqldump not found" >&2; exit 127; }; exec "$M"'
/** a container without a login: its own administrator, from the variables it was started with */
const CONTAINER_USER = ' -U "${POSTGRES_USER:-postgres}"'

function wrap(engine: DbEngine, client: string, mysqlDocker: boolean): string {
  const fallback = mysqlDocker ? '[ -z "$P" ] && P="${MYSQL_ROOT_PASSWORD:-$MARIADB_ROOT_PASSWORD}"; ' : ''
  return `IFS= read -r P; ${fallback}[ -n "$P" ] && export ${PASSWORD_ENV[engine]}="$P"; unset P; export PGCONNECT_TIMEOUT=10; ${client}`
}

const quoted = (args: string[]): string => args.map(q).join(' ')

/** with a login: TCP on 127.0.0.1, as the SSH account; without: the local socket, or the container's own user */
function postgresTarget(inst: ClientInstance, user: string | undefined): string[] {
  if (inst.source === 'local')
    return user ? ['-h', '127.0.0.1', '-p', String(inst.port), '-U', user] : ['-p', String(inst.port)]
  return user ? ['-U', user] : []
}

function postgresArgs({ inst, creds }: ClientConnection, tool: string, db: string | null | undefined): string {
  const local = inst.source === 'local'
  const user = creds?.user
  const target = postgresTarget(inst, user)
  const database = check(NAME, db || creds?.database || 'postgres', 'database')
  const container = local || user ? '' : CONTAINER_USER
  if (tool === 'dump') return `exec pg_dump ${quoted([...target, '-d', database])}${container}`
  const options = ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-P', 'null=' + NULL, '-P', 'pager=off']
  return `exec psql ${quoted([...options, ...target, '-d', database, '-f', '-'])}${container}`
}

function mysqlTarget(inst: ClientInstance, user: string | undefined): string[] {
  if (!user) return inst.source === 'docker' ? ['-uroot'] : []
  return inst.source === 'local'
    ? ['--protocol=TCP', '-h', '127.0.0.1', '-P', String(inst.port), '-u', user]
    : ['-u', user]
}

function mysqlArgs({ inst, creds }: ClientConnection, tool: string, db: string | null | undefined): string {
  const target = mysqlTarget(inst, creds?.user)
  if (tool === 'dump') {
    const options = ['--single-transaction', '--routines', '--triggers', '--events', '--no-tablespaces']
    return `${MYSQL_DUMP} ${quoted([...target, ...options, check(NAME, db, 'database')])}`
  }
  const database = db ? [check(NAME, db, 'database')] : []
  return `${MYSQL_BIN} ${quoted(['--batch', '--binary-mode', '--connect-timeout=10', ...target, ...database])}`
}

function redisArgs({ inst, creds }: ClientConnection, tool: string, db: string | null | undefined): string {
  const target = [
    ...(inst.source === 'local' ? ['-p', String(inst.port)] : []),
    ...(creds?.user ? ['--user', creds.user] : []),
  ]
  if (tool === 'dump') return `exec redis-cli ${quoted([...target, '--rdb', '-'])}`
  const database = db != null && db !== '' ? ['-n', String(Number(db) || 0)] : []
  return `exec redis-cli ${quoted(['--no-raw', ...target, ...database])}`
}

const ARGS: Record<DbEngine, typeof postgresArgs> = { postgres: postgresArgs, mysql: mysqlArgs, redis: redisArgs }

/** the account the command runs as: none, or root / postgres through sudo */
function sudoUser(conn: ClientConnection): string | null {
  const { inst, creds } = conn
  if (inst.source === 'docker') return conn.dockerSudo ? 'root' : null
  if (creds?.user || inst.engine === 'redis' || conn.sudo === 'no') return null
  return inst.engine === 'postgres' ? 'postgres' : 'root'
}

/** the command that starts the client; needsSudoPassword: the first stdin line is the sudo password */
export function command(conn: ClientConnection, { tool = 'client', db }: CommandOptions = {}) {
  const { inst, creds } = conn
  const mysqlDocker = inst.source === 'docker' && inst.engine === 'mysql' && !creds?.user
  let cmd = `sh -c ${q(wrap(inst.engine, ARGS[inst.engine](conn, tool, db), mysqlDocker))}`
  if (inst.source === 'docker') cmd = `docker exec -i ${q(check(CONTAINER, inst.container, 'container'))} ${cmd}`
  const user = sudoUser(conn)
  if (!user) return { cmd, needsSudoPassword: false }
  const pass = conn.sudo === 'pass'
  // -k: always ask, so that the password line is read even when sudo remembers a recent one
  const sudo = pass ? "sudo -k -S -p ''" : 'sudo -n'
  return { cmd: `${sudo}${user === 'root' ? '' : ' -u ' + user} ${cmd}`, needsSudoPassword: pass }
}

const pad = (n: number): string => String(n).padStart(2, '0')
const slug = (text: unknown): string =>
  String(text)
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 60)

/** web-shop-20261206-153000.sql.gz: the instance, the database and the time of a backup */
export function backupName(inst: ClientInstance, db: string | null | undefined, now = new Date()): string {
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const stamp = `${day}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const who = inst.source === 'docker' ? inst.container : `${inst.engine}-${inst.port}`
  return inst.engine === 'redis' ? `${slug(who)}-${stamp}.rdb.gz` : `${slug(who)}-${slug(db)}-${stamp}.sql.gz`
}

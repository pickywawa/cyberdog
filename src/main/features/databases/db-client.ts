// Database clients of the server (psql, mysql / mariadb, redis-cli, on the server or in a Docker container): finding
// the instances, then running SQL or Redis commands with the saved login.
import type { DbDiscovery } from '@shared/ops/types'
import dbModel from '../../../shared/databases/databases'
import type { AppContext } from '../../core/app-context'
import { decryptSecret } from '../../core/secrets'
import { exec, execSplit, lastLines, type SplitResult } from '../../core/shell'
import { docker, type Shell } from '../docker/docker-cli'
import { DbLogins } from './logins'

export type Instance = Record<string, unknown> & { id: string; engine: string }

/** An instance found on a connected server, and the client that talks to it. */
export interface DbTarget {
  client: DbClient
  connection: Shell
  instance: Instance
}

interface RunOptions {
  tool?: string
  db?: string
  data?: string
  timeout?: number
  max?: number
  wrapCmd?: (command: string) => string
}

export interface SqlOptions {
  db?: string
  readOnly?: boolean
  maxRows?: number
}

export interface SqlResult {
  results: Array<{ rows: string[][] } & Record<string, unknown>>
  error?: { message: string } | null
  cut?: boolean
  [field: string]: unknown
}

/** databases.js's command builder (its options are only known from their default value). */
const buildCommand = dbModel.command as (
  conn: Record<string, unknown>,
  options: { tool: string; db?: string },
) => { cmd: string; needsSudoPassword: boolean }

const SUDO_REFUSED = /sudo: a (terminal|password) is required|sudo: no tty|is not in the sudoers/i
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

export class DbClient {
  readonly logins: DbLogins

  constructor(private readonly ctx: AppContext) {
    this.logins = new DbLogins(
      () => ctx.settings.configRoot,
      () => ctx.t('err.keychain'),
    )
  }

  private serverId(connection: Shell): string {
    return connection.server?.id ?? ''
  }

  async discover(connection: Shell): Promise<DbDiscovery> {
    const result = await exec(connection.client, 'sh -s', { input: dbModel.SNAPSHOT, timeout: 20000 })
    const snapshot = dbModel.parseSnapshot(result.out)
    const containers = snapshot.bins.includes('docker') ? await this.containers(connection) : []
    // sudo: without password (NOPASSWD), with the saved password of the server, or not at all
    if (snapshot.sudo === 'nopass') connection.dbSudo = 'nopass'
    else connection.dbSudo = decryptSecret(connection.server?.pass) ? 'pass' : 'no'
    const all = [...snapshot.instances, ...containers] as Instance[]
    connection.dbInstances = new Map(all.map(x => [x.id, x]))
    const instances = [...connection.dbInstances.values()].map(x => {
      const login = this.logins.get(this.serverId(connection), x.id)
      return {
        ...dbModel.publicInstance(x),
        login: login ? { user: login.user, database: login.database, hasPass: !!login.pass } : null,
      }
    })
    return { sudo: connection.dbSudo, bins: snapshot.bins, instances } as DbDiscovery
  }

  instance(connection: Shell, id: string): Instance {
    const instance = connection.dbInstances?.get(id)
    if (!instance) throw new Error(this.ctx.t('db.err.gone'))
    return instance
  }

  /** The client reads the sudo password, then the database password, then the data, on stdin. */
  async run({ connection, instance }: DbTarget, options: RunOptions = {}): Promise<SplitResult> {
    const { tool = 'client', db, data = '', timeout, max, wrapCmd } = options
    const login = this.logins.get(this.serverId(connection), instance.id)
    const { cmd, needsSudoPassword } = buildCommand(
      { inst: instance, creds: login, sudo: connection.dbSudo, dockerSudo: !!connection.dockerSudo },
      { tool, db },
    )
    const pass = login ? login.pass : (instance.secret as string) || ''
    const sudoPassword = needsSudoPassword ? (decryptSecret(connection.server?.pass) || '') + '\n' : ''
    const result = await execSplit(connection.client, wrapCmd ? wrapCmd(cmd) : cmd, {
      input: sudoPassword + pass + '\n' + data,
      timeout,
      max,
    })
    if (result.timeout) throw new Error(this.ctx.t('db.err.timeout'))
    return result
  }

  fail(instance: Instance, result: SplitResult): Error {
    const { t } = this.ctx
    const message = dbModel.cleanError(instance.engine, result.err) || lastLines(result.out) || `exit ${result.code}`
    if (SUDO_REFUSED.test(message)) return new Error(t('db.err.sudo'))
    if (result.code === 127 && /not found/.test(message)) return new Error(t('db.err.client', { error: message }))
    return new Error(message)
  }

  async sql(target: DbTarget, statements: unknown, options: SqlOptions = {}): Promise<SqlResult> {
    const { instance } = target
    const { db, readOnly = true, maxRows } = options
    const result = await this.run(target, {
      db,
      data: dbModel.sqlScript(instance.engine, statements, { readOnly }),
    })
    const parsed = dbModel.parseSql(instance.engine, result.out, result.err, statements, { maxRows }) as SqlResult
    // an error in a statement (psql exits with 3, mysql names the line) is a result; anything else is a failure
    const inScript =
      instance.engine === 'postgres' ? result.code === 3 : /^ERROR \d+ \(\w+\) at line \d+/m.test(result.err)
    if (!parsed.results.length && !(inScript && parsed.error)) throw this.fail(instance, result)
    parsed.cut = result.cut
    return parsed
  }

  async redis(target: DbTarget, commands: unknown, { db }: { db?: string } = {}): Promise<string[]> {
    const { instance } = target
    const result = await this.run(target, { db, data: dbModel.redisScript(commands) })
    const parts = dbModel.splitRedis(result.out) as string[]
    if (!parts.length && (result.code !== 0 || result.err.trim())) throw this.fail(instance, result)
    const only = parts.length === 1 ? (parts[0] ?? '').trim() : ''
    if (/^\(error\) (NOAUTH|WRONGPASS)/.test(only)) throw new Error(only.replace(/^\(error\) /, ''))
    return parts
  }

  /** Database containers: images of a known engine, then their inspected settings. */
  private async containers(connection: Shell): Promise<unknown[]> {
    const { t } = this.ctx
    try {
      const ps = await docker(connection, t, ['ps', '-a', '--format', '{{json .}}'])
      const lines = ps.code === 0 ? ps.out.split('\n').filter(l => l.startsWith('{')) : []
      const names = lines
        .map(line => {
          try {
            return JSON.parse(line) as { Image?: string; Names?: string }
          } catch {
            return {}
          }
        })
        .filter(x => dbModel.imageEngine(x.Image))
        .map(x => x.Names)
        .filter((name): name is string => CONTAINER_NAME.test(name || ''))
      const inspected = names.length ? await docker(connection, t, ['inspect', ...names]) : null
      let details: unknown[] = []
      try {
        details =
          inspected?.code === 0 ? (JSON.parse(inspected.out.slice(inspected.out.indexOf('['))) as unknown[]) : []
      } catch {
        // unreadable: the containers are listed without their settings
      }
      return dbModel.parseContainers(lines, details) as unknown[]
    } catch {
      return []
    }
  }
}

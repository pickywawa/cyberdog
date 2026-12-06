// What the database modules share: the engines, the names they accept, quoting and the markers of the scripts.
// Databases run over SSH with the server's own clients (psql, mysql / mariadb, redis-cli), on the server or in the
// database's Docker container. Secrets never go in a command line: the passwords are written on the client's stdin.
import type { DbEngine } from '../ops/types'

export const q = (value: unknown): string => "'" + String(value).replace(/'/g, "'\\''") + "'"
/** how psql prints NULL (an empty string stays empty) */
export const NULL = '␀'
/** written after each statement: where its output ends */
export const MARK = '@@CYBERDOG-END@@'
export const ENGINES: Record<DbEngine, string> = { postgres: 'PostgreSQL', mysql: 'MySQL', redis: 'Redis' }
export const DEFAULT_PORT: Record<DbEngine, number> = { postgres: 5432, mysql: 3306, redis: 6379 }
export const SYSTEM_DBS: Record<DbEngine, string[]> = {
  postgres: ['postgres'],
  mysql: ['mysql', 'information_schema', 'performance_schema', 'sys'],
  redis: [],
}
/** database, schema, table and user names: any text, always quoted */
export const NAME = /^[^\0\r\n]{1,128}$/
export const CONTAINER = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/

export function check(pattern: RegExp, value: unknown, what: string): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('invalid ' + what)
  return value
}

/** a whole number from 0 to max */
export function int(value: unknown, max: number): number {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new Error('invalid number')
  return n
}

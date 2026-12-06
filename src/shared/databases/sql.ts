// SQL for PostgreSQL and MySQL / MariaDB: splitting a script into statements, the read-only check, the script sent
// to the client and the reading of its output.
import type { DbCell } from '../ops/types'
import { MARK, NAME, NULL, check } from './common'

export type Dialect = 'postgres' | 'mysql' | string

/** a scanner over a script: each skip method moves past one token that cannot hold a `;` */
class Scanner {
  i = 0
  constructor(
    readonly text: string,
    readonly mysql: boolean,
  ) {}

  at(offset = 0): string {
    return this.text[this.i + offset] ?? ''
  }

  toLineEnd(): void {
    while (this.i < this.text.length && this.text[this.i] !== '\n') this.i++
  }

  /** a block comment; PostgreSQL nests them */
  blockComment(): void {
    let depth = 1
    this.i += 2
    while (this.i < this.text.length && depth) {
      const pair = this.at() + this.at(1)
      if (!this.mysql && pair === '/*') depth++
      if (pair === '*/') depth--
      this.i += pair === '*/' || (!this.mysql && pair === '/*') ? 2 : 1
    }
  }

  /** a string or quoted identifier: doubled quotes; backslash escapes in MySQL strings and PostgreSQL E'' */
  quoted(quote: string): void {
    const escapes = this.mysql ? quote !== '`' : quote === "'" && /[eE]/.test(this.at(-1)) && !/\w/.test(this.at(-2))
    this.i++
    while (this.i < this.text.length) {
      if (escapes && this.at() === '\\') this.i += 2
      else if (this.at() === quote && this.at(1) === quote) this.i += 2
      else if (this.at() === quote) break
      else this.i++
    }
    this.i++
  }

  /** a PostgreSQL dollar quote ($$…$$, $tag$…$tag$); false when the $ is something else */
  dollarQuote(): boolean {
    const tag = /^\$([A-Za-z_][\w]*)?\$/.exec(this.text.slice(this.i))?.[0]
    if (!tag || /[\w$]/.test(this.at(-1))) return false
    const end = this.text.indexOf(tag, this.i + tag.length)
    this.i = end < 0 ? this.text.length : end + tag.length
    return true
  }

  /** -- comment (MySQL wants a space after it), # comment in MySQL */
  lineComment(): boolean {
    if (this.mysql && this.at() === '#') return true
    return this.at() + this.at(1) === '--' && (!this.mysql || /\s/.test(this.at(2) || ' '))
  }

  /** moves past a comment, string or quote at the position; false when there is none */
  skip(): boolean {
    const [c, d] = [this.at(), this.at(1)]
    if (this.lineComment()) this.toLineEnd()
    else if (c === '/' && d === '*') this.blockComment()
    else if (c === "'" || c === '"' || (this.mysql && c === '`')) this.quoted(c)
    else return !this.mysql && c === '$' && this.dollarQuote()
    return true
  }
}

export function stripComments(statement: string, dialect: Dialect): string {
  const comments = dialect === 'mysql' ? /(--\s[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)/g : /(--[^\n]*|\/\*[\s\S]*?\*\/)/g
  return statement.replace(comments, ' ')
}

/**
 * The statements of a script: separated by `;` outside strings, quoted names, comments and (PostgreSQL) dollar
 * quotes. psql runs backslash commands (\! runs a shell) and the mysql client its own ones: both are refused.
 */
export function splitSql(text: string, dialect: Dialect): string[] {
  const mysql = dialect === 'mysql'
  const scanner = new Scanner(text, mysql)
  const statements: string[] = []
  let start = 0
  const cut = (end: number): void => {
    const statement = text.slice(start, end).trim()
    if (statement && stripComments(statement, dialect).trim()) statements.push(statement)
    start = end + 1
  }
  while (scanner.i < text.length) {
    if (scanner.skip()) continue
    if (scanner.at() === '\\') throw new Error(mysql ? 'mysql-meta' : 'psql-meta')
    if (scanner.at() === ';') cut(scanner.i)
    scanner.i++
  }
  cut(text.length)
  if (mysql && statements.some(s => /^(delimiter|source|system)\b/i.test(stripComments(s, dialect).trim())))
    throw new Error('mysql-meta')
  return statements
}

/** the first word of a statement, lowercase: select, update… */
export const firstWord = (statement: string, dialect: Dialect): string =>
  /^[\s(]*([A-Za-z]+)/.exec(stripComments(statement, dialect))?.[1]?.toLowerCase() ?? ''

const READ_SQL = new Set(['select', 'show', 'explain', 'describe', 'desc', 'values', 'table', 'with'])
export const isReadSql = (statement: string, dialect: Dialect): boolean => READ_SQL.has(firstWord(statement, dialect))

/** the script sent to the client: after each statement a marker tells where its output ends and the rows it counted */
export function sqlScript(engine: Dialect, statements: string[], { readOnly = true } = {}): string {
  const body = statements.map(statement => statement.replace(/;\s*$/, ''))
  if (engine === 'postgres')
    return (
      (readOnly ? 'SET default_transaction_read_only = on;\n' : '') +
      body.map(statement => `${statement}\n;\n\\echo ${MARK} :ROW_COUNT\n`).join('')
    )
  return (
    (readOnly ? 'SET SESSION TRANSACTION READ ONLY;\n' : '') +
    body.map(statement => `${statement}\n;\nSELECT ROW_COUNT() AS \`${MARK}\`;\n`).join('')
  )
}

/** psql --csv, character by character: quoted fields keep their text, an unquoted ␀ is NULL */
class CsvReader {
  readonly rows: DbCell[][] = []
  private row: DbCell[] = []
  private field = ''
  private quoted = false
  private wasQuoted = false

  constructor(private readonly text: string) {}

  read(): DbCell[][] {
    for (let i = 0; i < this.text.length; i++) i = this.quoted ? this.inQuotes(i) : this.outside(i)
    if (this.field || this.wasQuoted || this.row.length) this.endRow()
    return this.rows
  }

  /** the index of the last character used */
  private inQuotes(i: number): number {
    const c = this.text[i]
    if (c === '"' && this.text[i + 1] === '"') {
      this.field += '"'
      return i + 1
    }
    if (c === '"') this.quoted = false
    else this.field += c
    return i
  }

  private outside(i: number): number {
    const c = this.text[i]
    if (c === '"') this.quoted = this.wasQuoted = true
    else if (c === ',') this.endField()
    else if (c !== '\n' && c !== '\r') this.field += c
    else {
      this.endRow()
      return c === '\r' && this.text[i + 1] === '\n' ? i + 1 : i
    }
    return i
  }

  private endField(): void {
    this.row.push(this.wasQuoted || this.field !== NULL ? this.field : null)
    this.field = ''
    this.wasQuoted = false
  }

  private endRow(): void {
    this.endField()
    this.rows.push(this.row)
    this.row = []
  }
}

export const parseCsv = (text: string): DbCell[][] => new CsvReader(text).read()

const TSV_ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\' }
/** mysql --batch: NULL is the word, \n \t… are escaped */
const unTsv = (value: string): DbCell =>
  value === 'NULL' ? null : value.replace(/\\(.)/g, (_, c: string) => TSV_ESCAPES[c] ?? c)

export interface SqlTable {
  statement?: string
  columns: DbCell[] | null
  rows: DbCell[][]
  total?: number
  truncated?: boolean
  count?: number | null
  affected?: number | null
}

const table = (rows: DbCell[][], maxRows: number) => {
  const [columns = [], ...data] = rows
  return { columns, rows: data.slice(0, maxRows), total: data.length, truncated: data.length > maxRows }
}

function postgresResults(stdout: string, maxRows: number): SqlTable[] {
  const results: SqlTable[] = []
  let last = 0
  for (const found of stdout.matchAll(new RegExp(`^${MARK} (\\d*)$\\n?`, 'gm'))) {
    const chunk = stdout.slice(last, found.index).replace(/^\n/, '')
    last = (found.index ?? 0) + found[0].length
    const count = found[1] === '' ? null : Number(found[1])
    results.push(
      chunk.trim() ? { ...table(parseCsv(chunk), maxRows), count } : { columns: null, rows: [], affected: count },
    )
  }
  return results
}

function mysqlResults(stdout: string, maxRows: number): SqlTable[] {
  const results: SqlTable[] = []
  const lines = stdout.split('\n')
  let buffer: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    if (line !== MARK) {
      if (line !== '' || buffer.length) buffer.push(line)
      continue
    }
    const count = Number(lines[++i])
    const rows = buffer.map(text => text.split('\t').map(unTsv))
    results.push(
      rows.length
        ? { ...table(rows, maxRows), count: rows.length - 1 }
        : { columns: null, rows: [], affected: count >= 0 ? count : 0 },
    )
    buffer = []
  }
  return results
}

/** the messages of the client, without its warnings and noise; null when there is none */
export function cleanError(_engine: Dialect, stderr: string | null | undefined): string | null {
  const noise =
    /^Warning: Using a password|^mysql: Deprecated program name|^@@RC |^sending REPLCONF|^SYNC sent|^Transfer finished/i
  const lines = String(stderr || '')
    .split('\n')
    .map(line => line.replace(/\r$/, ''))
    .filter(line => line.trim() && !noise.test(line))
  if (!lines.length) return null
  return lines
    .map(line => line.replace(/^psql:<stdin>:\d+: /, '').replace(/^ERROR (\d+) \(\w+\) at line \d+: /, 'ERROR $1: '))
    .join('\n')
    .slice(0, 2000)
}

export interface SqlRun {
  results: SqlTable[]
  /** the statement that stopped the script (index null: the error is not about one statement) */
  error: { index: number | null; statement?: string; message: string } | null
}

/** the output of a script: one result per statement that ran, and the error that stopped it */
export function parseSql(
  engine: Dialect,
  { out, err }: { out: string; err: string },
  statements: string[],
  { maxRows = 2000 } = {},
) {
  const results = engine === 'postgres' ? postgresResults(out, maxRows) : mysqlResults(out, maxRows)
  results.forEach((result, i) => (result.statement = statements[i]))
  const message = cleanError(engine, err)
  const index = results.length
  let error: SqlRun['error'] = null
  if (message)
    error = index < statements.length ? { index, statement: statements[index], message } : { index: null, message }
  return { results, error } satisfies SqlRun
}

/** a name quoted for PostgreSQL ("…") or MySQL (`…`); values quoted as literals */
export const pgId = (name: unknown): string => '"' + check(NAME, name, 'name').replace(/"/g, '""') + '"'
export const pgLit = (value: unknown): string => "'" + String(value).replace(/'/g, "''") + "'"
export const myId = (name: unknown): string => '`' + check(NAME, name, 'name').replace(/`/g, '``') + '`'
export const myLit = (value: unknown): string => "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"

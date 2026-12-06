// Redis over redis-cli: the commands of the views, the script sent (one command per line, ECHO between the replies),
// the reading of --no-raw replies and the read-only check.
import { MARK, int } from './common'

const QUOTED: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' }

/** an argument as redis-cli reads it: bare when safe, quoted otherwise */
const redisArg = (arg: unknown): string => {
  const text = String(arg)
  return text && /^[\w:.\-*@/+?[\]{}^$|]+$/.test(text)
    ? text
    : '"' + text.replace(/[\\"\n\r\t]/g, c => QUOTED[c] ?? c) + '"'
}

export const redisLine = (args: unknown[]): string => args.map(redisArg).join(' ')

export type RedisCommand = string | unknown[]

export const redisScript = (commands: RedisCommand[]): string =>
  commands.map(command => (Array.isArray(command) ? redisLine(command) : command) + '\nECHO ' + MARK + '\n').join('')

/** the output of a script -> the text of each reply */
export function splitRedis(stdout: string): string[] {
  const replies: string[] = []
  let buffer: string[] = []
  for (const raw of stdout.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (line === `"${MARK}"`) {
      replies.push(buffer.join('\n'))
      buffer = []
    } else buffer.push(line)
  }
  return replies
}

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', a: '\x07', b: '\b' }
const unquote = (text: string): string =>
  text.replace(/\\(x[0-9a-fA-F]{2}|.)/g, (_, c: string) =>
    c[0] === 'x' && c.length === 3 ? String.fromCharCode(parseInt(c.slice(1), 16)) : (ESCAPES[c] ?? c),
  )

export type RedisReply = string | number | null | { error: string } | RedisReply[]

const SCALARS: ReadonlyArray<readonly [RegExp, (value: string) => RedisReply]> = [
  [/^\(nil\)$/, () => null],
  [/^\(empty (?:array|list or set)\)$/, () => []],
  [/^\(integer\) (-?\d+)$/, Number],
  [/^\(double\) (.+)$/, Number],
  [/^\(error\) ([\s\S]*)$/, error => ({ error })],
  [/^"([\s\S]*)"$/, unquote],
]

/** a scalar reply: (nil), (integer) 3, "text", (error) … */
function redisValue(reply: string): RedisReply {
  const text = reply.trim()
  for (const [pattern, read] of SCALARS) {
    const found = pattern.exec(text)
    if (found) return read(found[1] ?? '')
  }
  return text
}

const ITEM = /^(\d+)\) /

/** the arrays being filled, each with the column its items start at */
class Nesting {
  readonly root: RedisReply[] = []
  private readonly stack: Array<{ column: number; items: RedisReply[] }> = [{ column: 0, items: this.root }]

  get top(): RedisReply[] {
    return (this.stack[this.stack.length - 1] as { items: RedisReply[] }).items
  }

  /** closes the arrays deeper than the column of a new item */
  closeTo(column: number): void {
    while (this.stack.length > 1 && (this.stack[this.stack.length - 1]?.column ?? 0) > column) this.stack.pop()
  }

  open(column: number): void {
    const items: RedisReply[] = []
    this.top.push(items)
    this.stack.push({ column, items })
  }

  /** a line that is not an item continues the last string (a reply with newlines) */
  continueLast(text: string): void {
    const last = this.top.length - 1
    if (last >= 0 && typeof this.top[last] === 'string') this.top[last] += '\n' + text
  }
}

/** one line of an array reply: "1) 2) "a"" opens arrays until the value */
function readItem(nesting: Nesting, line: string): void {
  let column = line.length - line.trimStart().length
  let item = ITEM.exec(line.slice(column))
  if (!item) return nesting.continueLast(line.trim())
  nesting.closeTo(column)
  while (item) {
    column += item[0].length
    item = ITEM.exec(line.slice(column))
    if (item) nesting.open(column)
  }
  nesting.top.push(redisValue(line.slice(column)))
}

/** a --no-raw reply: a scalar, or arrays whose items are numbered "1) …" and indented by level */
export function parseRedis(text: string): RedisReply {
  const lines = text.split('\n').filter(line => line.trim())
  if (!lines.length) return null
  if (!/^\s*\d+\) /.test(lines[0] as string)) return redisValue(lines.join('\n'))
  const nesting = new Nesting()
  for (const line of lines) readItem(nesting, line)
  return nesting.root
}

/** INFO -> { field: value } */
export function parseInfo(text: unknown): Record<string, string> {
  const info: Record<string, string> = {}
  for (const line of (typeof text === 'string' ? text : '').split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon > 0 && !line.startsWith('#')) info[line.slice(0, colon)] = line.slice(colon + 1)
  }
  return info
}

/** a database of INFO keyspace: db0 -> { name: '0', keys: 12, expires: 1 } */
export interface RedisKeyspace {
  name: string
  keys?: number
  expires?: number
  [field: string]: string | number | undefined
}

export const keyspace = (info: Record<string, string>): RedisKeyspace[] =>
  Object.entries(info)
    .filter(([key]) => /^db\d+$/.test(key))
    .map(([key, value]) => ({
      name: key.slice(2),
      ...Object.fromEntries(
        value
          .split(',')
          .map(pair => pair.split('='))
          .map(([field, n]) => [field, Number(n)]),
      ),
    }))

/** CLIENT LIST -> one { field: value } per client */
export const parseClients = (text: unknown): Array<Record<string, string>> =>
  String(text || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map(line =>
      Object.fromEntries(
        line
          .trim()
          .split(' ')
          .map(pair => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]),
      ),
    )

/** the commands of the views */
export const REDIS = {
  overview: () => [['INFO']],
  keys: (pattern = '*', cursor: unknown = '0', count: unknown = 200) => [
    [
      'SCAN',
      String(int(cursor, 2 ** 64)),
      'MATCH',
      String(pattern || '*').slice(0, 500),
      'COUNT',
      String(int(count, 5000)),
    ],
  ],
  meta: (keys: string[]) =>
    keys.flatMap(key => [
      ['TYPE', key],
      ['TTL', key],
    ]),
  key: (key: string) => [
    ...[
      ['TYPE', key],
      ['TTL', key],
      ['MEMORY', 'USAGE', key],
      ['GET', key],
      ['HGETALL', key],
    ],
    ...[
      ['LRANGE', key, '0', '199'],
      ['SSCAN', key, '0', 'COUNT', '200'],
      ['ZRANGE', key, '0', '199', 'WITHSCORES'],
    ],
    ...[
      ['XREVRANGE', key, '+', '-', 'COUNT', '50'],
      ['STRLEN', key],
      ['HLEN', key],
      ['LLEN', key],
    ],
    ...[
      ['SCARD', key],
      ['ZCARD', key],
      ['XLEN', key],
    ],
  ],
  activity: () => [['CLIENT', 'LIST']],
  kill: (id: unknown) => [['CLIENT', 'KILL', 'ID', String(int(id, 2 ** 53))]],
  users: () => [['ACL', 'LIST']],
  logInfo: () => [
    ['CONFIG', 'GET', 'logfile'],
    ['CONFIG', 'GET', 'dir'],
  ],
}

const REDIS_READ = new Set([
  ...['get', 'mget', 'strlen', 'getrange', 'exists', 'type', 'ttl', 'pttl', 'expiretime', 'keys', 'scan', 'randomkey'],
  ...['hget', 'hgetall', 'hmget', 'hkeys', 'hvals', 'hlen', 'hscan', 'hexists', 'hstrlen', 'hrandfield'],
  ...['lrange', 'llen', 'lindex', 'lpos', 'smembers', 'scard', 'sismember', 'smismember', 'sscan', 'srandmember'],
  ...['sinter', 'sunion', 'sdiff', 'zrange', 'zrangebyscore', 'zrevrange', 'zrevrangebyscore', 'zrangebylex'],
  ...['zcard', 'zscore', 'zmscore', 'zrank', 'zrevrank', 'zscan', 'zcount', 'zlexcount'],
  ...['xrange', 'xrevrange', 'xlen', 'xinfo', 'xpending', 'info', 'dbsize', 'ping', 'echo', 'time', 'lastsave'],
  ...['role', 'select', 'dump', 'object', 'bitcount', 'getbit', 'bitpos', 'pfcount', 'geopos', 'geodist', 'geohash'],
  ...['georadius_ro', 'geosearch', 'json.get', 'json.type'],
])
/** the commands whose subcommand decides: CONFIG GET reads, CONFIG SET writes */
const REDIS_READ_SUB: Record<string, string[]> = {
  memory: ['usage', 'stats', 'doctor'],
  client: ['list', 'info', 'getname', 'id'],
  config: ['get'],
  acl: ['list', 'whoami', 'users', 'cat'],
  slowlog: ['get', 'len'],
  command: ['count', 'info', 'docs'],
  cluster: ['info', 'nodes'],
  module: ['list'],
  latency: ['latest', 'history'],
}

const redisWords = (line: string): string[] =>
  String(line)
    .trim()
    .match(/"(?:\\.|[^"\\])*"|'[^']*'|\S+/g) ?? []

export function isReadRedis(line: string): boolean {
  const [command = '', sub = ''] = redisWords(line).map(word => word.toLowerCase())
  return REDIS_READ.has(command) || !!REDIS_READ_SUB[command]?.includes(sub)
}

/** the editor's text: one command per line, blank lines and # comments skipped */
export const redisLines = (text: string): string[] =>
  String(text)
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))

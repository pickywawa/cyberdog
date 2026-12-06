// Log lines (journalctl -o json, files, docker) as one shape, and their severity.

export type LogLevel = 'error' | 'warn' | 'info' | 'debug'

export interface LogLine {
  /** ms since 1970 */
  ts?: number
  /** the program that wrote it */
  src?: string
  lv?: LogLevel
  m: string
  /** written on stderr */
  err?: boolean
}

/** syslog PRIORITY: 0-3 error, 4 warning, 5-6 info, 7 debug */
const LEVEL_OF_PRIORITY: LogLevel[] = ['error', 'error', 'error', 'error', 'warn', 'info', 'info', 'debug']

const ERROR = /\b(fatal|panic|crit(ical)?|alert|emerg|error|exception|traceback|segfault|failed|failure)\b/i
const WARNING = /\b(warn(ing)?|deprecated|timed? ?out|denied|refused|retry)\b/i

/** the level of a line without one of its own (nginx, applications, docker…) */
export function levelOf(text: string): LogLevel {
  if (ERROR.test(text) || /" 5\d\d /.test(text)) return 'error'
  if (WARNING.test(text) || /" 4\d\d /.test(text)) return 'warn'
  if (/\bdebug\b/i.test(text)) return 'debug'
  return 'info'
}

/** journald gives a message as bytes when it is not valid UTF-8 */
const messageText = (message: unknown): string =>
  Array.isArray(message) ? new TextDecoder().decode(Uint8Array.from(message as number[])) : String(message ?? '')

function journalLine(line: string): LogLine | null {
  try {
    const entry = JSON.parse(line) as Record<string, unknown>
    return {
      ts: Math.round(Number(entry.__REALTIME_TIMESTAMP) / 1000) || undefined,
      src: (entry.SYSLOG_IDENTIFIER || entry._COMM || entry._SYSTEMD_UNIT) as string | undefined,
      lv: LEVEL_OF_PRIORITY[Number(entry.PRIORITY)] ?? undefined,
      m: messageText(entry.MESSAGE),
    }
  } catch {
    return null // not JSON ("-- No entries --")
  }
}

/** a raw line of a source (journal, file, docker) */
export function normalize(kind: string, line: string, isErr?: boolean): LogLine {
  if (isErr) return { m: line, err: true }
  return (kind === 'journal' && journalLine(line)) || { m: line }
}

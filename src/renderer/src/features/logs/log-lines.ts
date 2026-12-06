// Lines of a log stream: their level, the filter by text and level, the matches to highlight (pure functions).
import type { LogLine } from '@shared/ops/types'

export type LineLevel = 'error' | 'warn' | 'info' | 'debug'
export type LevelFilter = 'all' | 'warn' | 'error'

export interface ShownLine {
  ts?: number
  src?: string
  lv: LineLevel
  m: string
}

const PERMISSION = /permission denied|insufficient permissions|not seeing messages from other users/i

/** a line of stderr (docker logs, tail…) is a warning, unless its text says a level of its own */
export function levelOfLine(line: LogLine, guess: (text: string) => LineLevel): LineLevel {
  if (typeof line.lv === 'string') return line.lv as LineLevel
  const level = guess(line.m)
  return line.err && level === 'info' ? 'warn' : level
}

export function toShownLine(line: LogLine, guess: (text: string) => LineLevel): ShownLine {
  return {
    ts: typeof line.ts === 'number' ? line.ts : undefined,
    src: typeof line.src === 'string' ? line.src : undefined,
    lv: levelOfLine(line, guess),
    m: line.m,
  }
}

/** the first lines tell when reading the logs needs more rights (sudo) */
export const needsPermission = (line: LogLine): boolean => PERMISSION.test(line.m)

function levelMatches(level: LineLevel, filter: LevelFilter): boolean {
  if (filter === 'all') return true
  return filter === 'warn' ? level === 'warn' || level === 'error' : level === 'error'
}

export function lineMatches(line: ShownLine, text: string, filter: LevelFilter): boolean {
  if (!levelMatches(line.lv, filter)) return false
  if (!text) return true
  const query = text.toLowerCase()
  return line.m.toLowerCase().includes(query) || (line.src ?? '').toLowerCase().includes(query)
}

export interface TextPart {
  text: string
  mark: boolean
}

/** the text cut around the occurrences of the filter, to highlight them */
export function highlightParts(text: string, query: string): TextPart[] {
  if (!query) return [{ text, mark: false }]
  const parts: TextPart[] = []
  const lower = text.toLowerCase()
  const needle = query.toLowerCase()
  let start = 0
  for (let found = lower.indexOf(needle); found >= 0; found = lower.indexOf(needle, start)) {
    if (found > start) parts.push({ text: text.slice(start, found), mark: false })
    parts.push({ text: text.slice(found, found + needle.length), mark: true })
    start = found + needle.length
  }
  if (start < text.length) parts.push({ text: text.slice(start), mark: false })
  return parts
}

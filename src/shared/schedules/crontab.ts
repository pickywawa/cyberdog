// Crontabs: their lines read as tasks (with the comment above as a name and the variables set before), the edits of
// the user's own crontab, and the script that runs a task now the way cron would.
import type { CronDraft, CronEntry, ScheduleEdit } from '../ops/types'
import { parseSchedule } from './cron'

/** the prefix of a line disabled by Cyberdog */
export const OFF = '#cyberdog-off# '
const SCHEDULE = /^(@\w+|\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.*)$/
const ENV = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/
const LABEL = /^#(?!cyberdog-off# )\s*(.+)$/

interface ParsedLine {
  schedule: string
  user: string | null
  command: string
}

/** a line of a system crontab: the user, then the command */
function withUser(rest: string): { user: string; command: string } | null {
  const [, user, command = ''] = rest.match(/^(\S+)\s+(.*)$/) ?? []
  return user ? { user, command } : null
}

function validSchedule(schedule: string): boolean {
  try {
    parseSchedule(schedule)
    return true
  } catch {
    return false
  }
}

/** a task line: its schedule, its user (system crontabs name one) and its command */
function parseLine(line: string, system: boolean): ParsedLine | null {
  const [, schedule = '', rest = ''] = line.trim().match(SCHEDULE) ?? []
  const owned = system ? withUser(rest) : { user: null, command: rest }
  if (!schedule || !owned || !owned.command.trim() || !validSchedule(schedule)) return null
  return { schedule, ...owned }
}

const unquote = (value: string): string => {
  const text = value.trim()
  return /^(['"]).*\1$/.test(text) && text.length > 1 ? text.slice(1, -1) : text
}

export interface CrontabSource {
  /** a system crontab (/etc/crontab, /etc/cron.d): each line names its user */
  system?: boolean
  source?: CronEntry['source']
  file?: string | null
}

/** the comment just above a task names it, unless it is commented-out code (or the crontab's column header) */
function labelOf(lines: string[], line: number, system: boolean): string | null {
  const label = LABEL.exec((lines[line - 1] ?? '').trim())?.[1]
  if (!label || parseLine(label, system) || /^m\s+h\s+dom\s+mon\s+dow\b/i.test(label)) return null
  return label.trim()
}

/** a variable line (NAME=value) sets the environment of the tasks below it */
function readVariable(trimmed: string, env: Record<string, string>): boolean {
  const variable = ENV.exec(trimmed)
  if (!variable || SCHEDULE.test(trimmed.split('=')[0] ?? '')) return false
  env[variable[1] as string] = unquote(variable[2] ?? '')
  return true
}

/** the text of one crontab -> its tasks with their line, name and environment */
export function parseCrontab(text: string, { system = false, source = 'user', file = null }: CrontabSource = {}) {
  const lines = String(text).replace(/\r/g, '').split('\n')
  const entries: CronEntry[] = []
  const env: Record<string, string> = {}
  lines.forEach((raw, line) => {
    const trimmed = raw.trim()
    const disabled = raw.startsWith(OFF)
    if (!trimmed || (trimmed.startsWith('#') && !disabled) || (!disabled && readVariable(trimmed, env))) return
    const entry = parseLine(disabled ? raw.slice(OFF.length) : raw, system)
    if (!entry) return
    const name = labelOf(lines, line, system)
    entries.push({
      ...entry,
      ...{ id: `${source}:${file || ''}:${line}`, source, file, line, raw, disabled },
      ...{ name: name ?? '', labelLine: name == null ? null : line - 1, env: { ...env } },
    })
  })
  return entries
}

function clean(value: unknown, what: string): string {
  const text = String(value ?? '').trim()
  if (/[\r\n]/.test(text)) throw new Error(`invalid ${what}`)
  return text
}

/** the lines of a task: its name as a comment, then its line (disabled or not) */
export function formatEntry({ schedule, command, name = '', disabled = false }: CronDraft & { disabled?: boolean }) {
  const when = clean(schedule, 'schedule')
  const what = clean(command, 'command')
  const label = clean(name, 'name')
  parseSchedule(when)
  if (!what) throw new Error('command required')
  return [...(label ? ['# ' + label] : []), (disabled ? OFF : '') + when + ' ' + what]
}

function linesOf(text: string): string[] {
  const lines = String(text).replace(/\r/g, '').replace(/\n+$/, '').split('\n')
  return lines.length === 1 && !lines[0] ? [] : lines
}

/** what replaces a task (and its name) for an edit */
function replacement(edit: ScheduleEdit, entry: CronEntry, lines: string[]): string[] {
  if (edit.type === 'delete') return []
  if (edit.type === 'update') return formatEntry({ ...edit.entry, disabled: entry.disabled })
  const label = entry.labelLine != null ? [lines[entry.labelLine] as string] : []
  return [...label, entry.disabled ? entry.raw.slice(OFF.length) : OFF + entry.raw]
}

/** the crontab after an edit; throws "crontab changed" when the line is no longer the one the window showed */
export function applyEdit(text: string, edit: ScheduleEdit): string {
  const lines = linesOf(text)
  if (edit.type === 'add') {
    if (lines.length && lines[lines.length - 1]?.trim()) lines.push('')
    return [...lines, ...formatEntry(edit.entry)].join('\n') + '\n'
  }
  if (!['delete', 'toggle', 'update'].includes(edit.type)) throw new Error('invalid edit')
  if (!Number.isSafeInteger(edit.line) || lines[edit.line] !== edit.raw) throw new Error('crontab changed')
  const entry = parseCrontab(lines.join('\n')).find(found => found.line === edit.line)
  if (!entry) throw new Error('crontab changed')
  const start = entry.labelLine ?? edit.line
  lines.splice(start, edit.line - start + 1, ...replacement(edit, entry, lines))
  return lines.join('\n').replace(/\n+$/, '') + '\n'
}

/** cron's rule: an unescaped % ends the command, the rest (% as newlines) is its stdin; \% is a literal % */
export function cronCommand(line: string): { command: string; stdin: string | undefined } {
  let command = ''
  let i = 0
  for (; i < line.length && line[i] !== '%'; i++) {
    const escaped = line[i] === '\\' && line[i + 1] === '%'
    command += escaped ? '%' : line[i]
    if (escaped) i++
  }
  if (i >= line.length) return { command, stdin: undefined }
  const rest = line
    .slice(i + 1)
    .replace(/(^|[^\\])%/g, '$1\n')
    .replace(/\\%/g, '%')
  return { command, stdin: rest + '\n' }
}

export const q = (value: string): string => `'${String(value).replace(/'/g, `'\\''`)}'`

/** the script that runs a task now the way cron would: from $HOME, with the crontab's variables and SHELL */
export function runScript(entry: Pick<CronEntry, 'command'> & { env?: Record<string, string> }): string {
  const { command } = cronCommand(entry.command)
  const env = Object.entries(entry.env || {}).filter(([key]) => /^[A-Za-z_]\w*$/.test(key))
  const shell = env.find(([key]) => key === 'SHELL')?.[1] || '/bin/sh'
  return [
    'cd "$HOME" 2>/dev/null || cd /',
    ...env.map(([key, value]) => `export ${key}=${q(value)}`),
    `exec ${q(shell)} -c ${q(command)}`,
  ].join('\n')
}

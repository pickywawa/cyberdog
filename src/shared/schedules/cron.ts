// Cron expressions: their syntax, their next runs and a sentence that says when they run.

const KEYWORDS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** [min, max] of minute, hour, day of month, month, day of week (7 is Sunday too) */
const FIELDS: ReadonlyArray<readonly [number, number]> = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
]
const MONTH = 3
const WEEKDAY = 4
const NAMES: Record<number, string[]> = { [MONTH]: MONTHS, [WEEKDAY]: DAYS }

/** a field the expression gets wrong (index from 0), and its text */
export class CronError extends Error {
  constructor(
    readonly field: number,
    readonly value: string,
  ) {
    super(`Invalid field ${field + 1}: ${value}`)
  }
}

export interface CronSchedule {
  expr: string
  /** @reboot: no runs */
  reboot?: boolean
  fields?: string[]
  minute?: Set<number>
  hour?: Set<number>
  dom?: Set<number>
  month?: Set<number>
  dow?: Set<number>
  /** the day of month / of week was "*": cron then needs the other one only */
  domStar?: boolean
  dowStar?: boolean
}

type TimedSchedule = Required<CronSchedule>

/** one value of a field: a number or a month / day name */
function valueOf(text: string, field: number, whole: string): number {
  const [min, max] = FIELDS[field] as readonly [number, number]
  const named = (NAMES[field] ?? []).indexOf(text.toLowerCase())
  const number = /^\d+$/.test(text) ? Number(text) : NaN
  const value = named >= 0 ? named + (field === MONTH ? 1 : 0) : number
  if (!(value >= min && value <= max)) throw new CronError(field, whole)
  return value
}

/** the first and last value of a part: *, a-b, or a (alone, or the start of a step: a/5) */
function bounds(range: string, stepped: boolean, field: number, whole: string): [number, number] {
  const [min, max] = FIELDS[field] as readonly [number, number]
  const last = field === WEEKDAY ? 6 : max
  if (range === '*') return [min, last]
  if (range.includes('-')) {
    const [from = '', to = ''] = range.split('-')
    return [valueOf(from, field, whole), valueOf(to, field, whole)]
  }
  const from = valueOf(range, field, whole)
  return [from, stepped ? last : from]
}

/** the values a field allows: "1-5", "*\/15", "mon,wed", "0" */
function parseField(text: string, field: number): Set<number> {
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const [, range = '', step] = part.match(/^(\*|[^-/]+(?:-[^-/]+)?)(?:\/(\d+))?$/) ?? []
    if (!range) throw new CronError(field, text)
    const every = step == null ? 1 : Number(step)
    const [from, to] = bounds(range, step != null, field, text)
    if (!(every >= 1) || from > to) throw new CronError(field, text)
    for (let value = from; value <= to; value += every) values.add(field === WEEKDAY && value === 7 ? 0 : value)
  }
  return values
}

/** "0 3 * * 1-5" or "@daily" -> its schedule; throws a CronError */
export function parseSchedule(expression: string): CronSchedule {
  const expr = String(expression || '').trim()
  if (expr === '@reboot') return { reboot: true, expr }
  const fields = (KEYWORDS[expr.toLowerCase()] ?? expr).split(/\s+/)
  if (fields.length !== 5 || !fields[0])
    throw new CronError(fields.length > 5 ? 5 : Math.max(0, fields.length - 1), expr)
  const [minute, hour, dom, month, dow] = fields.map(parseField)
  return {
    ...{ expr, fields, minute, hour, dom, month, dow },
    domStar: (fields[2] ?? '').startsWith('*'),
    dowStar: (fields[4] ?? '').startsWith('*'),
  }
}

/** cron runs on a day when both day fields match, or either one when neither is "*" */
function dayMatches(schedule: TimedSchedule, date: Date): boolean {
  const dom = schedule.dom.has(date.getUTCDate())
  const dow = schedule.dow.has(date.getUTCDay())
  return schedule.domStar || schedule.dowStar ? dom && dow : dom || dow
}

/** moves the date to the next minute that may match; false when it already matches */
function skip(schedule: TimedSchedule, date: Date): boolean {
  if (!schedule.month.has(date.getUTCMonth() + 1)) {
    date.setUTCMonth(date.getUTCMonth() + 1, 1)
    date.setUTCHours(0, 0)
  } else if (!dayMatches(schedule, date)) {
    date.setUTCDate(date.getUTCDate() + 1)
    date.setUTCHours(0, 0)
  } else if (!schedule.hour.has(date.getUTCHours())) date.setUTCHours(date.getUTCHours() + 1, 0)
  else if (!schedule.minute.has(date.getUTCMinutes())) date.setUTCMinutes(date.getUTCMinutes() + 1)
  else return false
  return true
}

/** the next runs after a time of the server's wall clock (ms, read through the UTC getters) */
export function nextRuns(schedule: CronSchedule, from: number, count = 5): number[] {
  if (schedule.reboot) return []
  const runs: number[] = []
  const date = new Date(Math.floor(from / 60000) * 60000 + 60000)
  const lastYear = new Date(from).getUTCFullYear() + 8
  for (let guard = 0; runs.length < count && guard < 200000 && date.getUTCFullYear() <= lastYear; guard++) {
    if (skip(schedule as TimedSchedule, date)) continue
    runs.push(date.getTime())
    date.setUTCMinutes(date.getUTCMinutes() + 1)
  }
  return runs
}

export type Translate = (key: string, vars?: Record<string, unknown>) => string

const pad = (n: number): string => String(n).padStart(2, '0')
const sorted = (set: Set<number>): number[] => [...set].sort((a, b) => a - b)
const isAll = (set: Set<number>, field: number): boolean => {
  const [min, max] = FIELDS[field] as readonly [number, number]
  return set.size === (field === WEEKDAY ? 7 : max - min + 1)
}
/** n of "*\/n" (or "0/n" for minutes and hours), 0 otherwise */
const stepOf = (text: string, field: number): number => {
  const found = text.match(/^\*\/(\d+)$/) ?? (field < 2 ? text.match(/^0\/(\d+)$/) : null)
  return found ? Number(found[1]) : 0
}

/** names of days, months and lists in the interface's language */
function words(lang: string) {
  const list = (items: string[]): string => {
    try {
      return new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(items)
    } catch {
      return items.join(', ')
    }
  }
  const day = (n: number): string =>
    new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 7 + n))
  const month = (n: number): string =>
    new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, n - 1, 1))
  return { list, day, month }
}

/** every minute, every n minutes, hourly at :mm, every n hours: null when it is not that frequent */
function frequent(s: TimedSchedule, tr: Translate, everyDay: boolean): string | null {
  const minute = sorted(s.minute)[0] ?? 0
  const minuteStep = stepOf(s.fields[0] ?? '', 0)
  const hourStep = stepOf(s.fields[1] ?? '', 1)
  if (!everyDay) return null
  if (isAll(s.hour, 1)) {
    if (isAll(s.minute, 0)) return tr('cron.d.every_minute')
    if (minuteStep) return tr('cron.d.every_n_minutes', { n: minuteStep })
    if (s.minute.size === 1) return tr('cron.d.hourly', { mm: pad(minute) })
  }
  return s.minute.size === 1 && hourStep ? tr('cron.d.every_n_hours', { n: hourStep, mm: pad(minute) }) : null
}

/** daily, on weekdays, weekly or monthly at a few times */
function atTimes(s: TimedSchedule, tr: Translate, lang: string): string {
  const { list, day, month } = words(lang)
  const months = (text: string): string =>
    isAll(s.month, MONTH) ? text : tr('cron.d.in_months', { text, months: list(sorted(s.month).map(month)) })
  const times = list(sorted(s.hour).flatMap(h => sorted(s.minute).map(m => `${pad(h)}:${pad(m)}`)))
  if (s.domStar && s.dowStar) return months(tr('cron.d.daily', { times }))
  if (s.domStar) {
    const days = sorted(s.dow)
    if (days.join() === '1,2,3,4,5') return months(tr('cron.d.weekdays', { times }))
    return months(tr('cron.d.weekly', { days: list(days.map(day)), times }))
  }
  if (s.dowStar) return months(tr('cron.d.monthly', { days: list(sorted(s.dom).map(String)), times }))
  return tr('cron.d.custom')
}

/** when a schedule runs, in a sentence of the interface's language */
export function describe(schedule: CronSchedule, tr: Translate, lang = 'en'): string {
  if (schedule.reboot) return tr('cron.d.reboot')
  const s = schedule as TimedSchedule
  const everyDay = s.domStar && s.dowStar && isAll(s.month, MONTH)
  const often = frequent(s, tr, everyDay)
  if (often) return often
  if (s.minute.size * s.hour.size > 4) return tr('cron.d.custom')
  return atTimes(s, tr, lang)
}

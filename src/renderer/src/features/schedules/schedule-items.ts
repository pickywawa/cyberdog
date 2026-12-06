// The scheduled tasks of a snapshot as the panel lists them (crontab lines, periodic scripts, systemd timers), in
// the server's wall clock: times are milliseconds read through the UTC getters (pure functions).
import type { CronEntry, PeriodicJob, ScheduleSnapshot, SystemdTimer } from '@shared/ops/types'
import type { Translate } from '../../i18n'
import * as scheduleTools from '@shared/schedules/cron'
import type { CronSchedule } from '@shared/schedules/cron'
import { uptimeText } from '../dashboard/health'

export type ScheduleFilter = 'all' | 'cron' | 'timers' | 'failed'
export const SCHEDULE_FILTERS: ScheduleFilter[] = ['all', 'cron', 'timers', 'failed']

export interface ScheduleItem {
  id: string
  kind: 'cron' | 'timer'
  title: string
  /** the schedule in words */
  desc: string
  /** where it is written */
  where: string
  schedule: CronSchedule | null
  next: number | null
  last: number | null
  /** a line of the connected user's crontab: editable */
  editable: boolean
  failed: boolean
  disabled: boolean
  command: string
  origin: CronEntry | PeriodicJob | SystemdTimer
}

/** the server's wall clock now, from the snapshot taken at `at` (ms of this computer) */
export const serverWall = (snapshot: ScheduleSnapshot, at: number, now = Date.now()): number =>
  (snapshot.now + snapshot.offset) * 1000 + (now - at)

export function relativeTime(ms: number, now: number, t: Translate): string {
  const seconds = Math.round((ms - now) / 1000)
  if (seconds < 60 && seconds > -60) return t('cron.soon')
  if (seconds > 0) return t('cron.in', { time: uptimeText(seconds, t) })
  return t('cron.ago', { time: uptimeText(-seconds, t) })
}

export const wallDate = (ms: number, lang: string): string =>
  new Intl.DateTimeFormat(lang, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(ms)

function cronItem(entry: CronEntry, now: number, t: Translate, lang: string): ScheduleItem {
  let schedule: CronSchedule | null = null
  let desc = entry.schedule
  try {
    schedule = scheduleTools.parseSchedule(entry.schedule)
    desc = scheduleTools.describe(schedule, t, lang)
  } catch {
    // shown as written
  }
  const user = entry.source === 'user'
  return {
    id: entry.id,
    kind: 'cron',
    title: entry.name || entry.command,
    desc,
    where: user
      ? t('cron.source_user', { user: entry.user })
      : t('cron.source_file', { file: entry.file, user: entry.user }),
    schedule,
    next: schedule && !entry.disabled ? (scheduleTools.nextRuns(schedule, now, 1)[0] ?? null) : null,
    last: null,
    editable: user,
    failed: false,
    disabled: entry.disabled,
    command: entry.command,
    origin: entry,
  }
}

function periodicItem(job: PeriodicJob, t: Translate): ScheduleItem {
  return {
    id: job.id,
    kind: 'cron',
    title: job.file.split('/').pop() ?? job.file,
    desc: t('cron.periodic', { dir: `/etc/cron.${job.period}` }),
    where: t('cron.source_file', { file: job.file, user: 'root' }),
    schedule: null,
    next: null,
    last: null,
    editable: false,
    failed: false,
    disabled: false,
    command: job.command,
    origin: job,
  }
}

function timerItem(timer: SystemdTimer, offset: number, t: Translate): ScheduleItem {
  return {
    id: timer.id,
    kind: 'timer',
    title: timer.name.replace(/\.timer$/, ''),
    desc: timer.description || timer.schedule,
    where: t('cron.source_timer'),
    schedule: null,
    next: timer.next ? (timer.next + offset) * 1000 : null,
    last: timer.last ? (timer.last + offset) * 1000 : null,
    editable: false,
    failed: !!timer.result && timer.result !== 'success',
    disabled: timer.active !== 'active',
    command: '',
    origin: timer,
  }
}

export function scheduleItems(snapshot: ScheduleSnapshot, now: number, t: Translate, lang: string): ScheduleItem[] {
  return [
    ...snapshot.entries.map(entry => cronItem(entry, now, t, lang)),
    ...snapshot.periodic.map(job => periodicItem(job, t)),
    ...snapshot.timers.map(timer => timerItem(timer, snapshot.offset, t)),
  ]
}

const FILTER_TESTS: Record<ScheduleFilter, (item: ScheduleItem) => boolean> = {
  all: () => true,
  cron: item => item.kind === 'cron',
  timers: item => item.kind === 'timer',
  failed: item => item.failed,
}

export const countOf = (items: ScheduleItem[], filter: ScheduleFilter): number =>
  items.filter(FILTER_TESTS[filter]).length

function searchText(item: ScheduleItem): string {
  const origin = item.origin as { schedule?: string; name?: string; unit?: string }
  return [item.title, item.desc, item.command, origin.schedule, origin.name, origin.unit, item.where]
    .join(' ')
    .toLowerCase()
}

/** the failed first, then the enabled, by next run, then by name */
export function shownItems(items: ScheduleItem[], filter: ScheduleFilter, query: string): ScheduleItem[] {
  const needle = query.toLowerCase()
  return items
    .filter(item => FILTER_TESTS[filter](item) && (!needle || searchText(item).includes(needle)))
    .sort(
      (a, b) =>
        Number(b.failed) - Number(a.failed) ||
        Number(a.disabled) - Number(b.disabled) ||
        (a.next ?? Infinity) - (b.next ?? Infinity) ||
        a.title.localeCompare(b.title),
    )
}

/** the next run, or why there is none */
export function nextText(item: ScheduleItem, now: number, t: Translate): string {
  if (item.disabled) return t('cron.disabled')
  if (item.next) return relativeTime(item.next, now, t)
  return item.schedule?.reboot ? t('cron.at_boot') : '—'
}

export const PRESETS: ReadonlyArray<readonly [string, string]> = [
  ['every_5', '*/5 * * * *'],
  ['hourly', '0 * * * *'],
  ['daily', '0 3 * * *'],
  ['weekdays', '0 9 * * 1-5'],
  ['weekly', '0 9 * * 1'],
  ['monthly', '0 4 1 * *'],
  ['reboot', '@reboot'],
]

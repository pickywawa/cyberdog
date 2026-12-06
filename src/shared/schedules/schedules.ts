// Scheduled tasks: crontabs (the user's and the system's), periodic scripts and systemd timers, over SSH without an
// agent. One shell script takes a snapshot of them; this pure model reads it. Cron expressions are in cron.ts, the
// crontab lines and their edits in crontab.ts.
import type { CronEntry, PeriodicJob, ScheduleSnapshot, SystemdTimer } from '../ops/types'
import { parseCrontab } from './crontab'

/** the snapshot: sections delimited by @@ markers; the times are converted to epoch seconds on the server */
export const SNAPSHOT = `
export LC_ALL=C
echo '@@NOW'
date '+%s %z'
id -un
echo '@@CRON'
if command -v crontab >/dev/null 2>&1; then crontab -l 2>/dev/null; rc=$?; echo; echo "@@CRONRC $rc"; else echo '@@CRONRC 127'; fi
for f in /etc/crontab /etc/cron.d/*; do
  [ -f "$f" ] && [ -r "$f" ] || continue
  echo "@@FILE $f"
  cat "$f"
  echo
done
echo '@@PERIODIC'
for d in hourly daily weekly monthly; do
  [ -d "/etc/cron.$d" ] || continue
  for f in /etc/cron.$d/*; do [ -f "$f" ] && [ -x "$f" ] && echo "$d $f"; done
done
echo '@@CRONSVC'
if command -v systemctl >/dev/null 2>&1; then
  for u in cron.service crond.service cronie.service; do
    [ "$(systemctl show -p LoadState --value "$u" 2>/dev/null)" = loaded ] && { echo "$u"; break; }
  done
fi
echo '@@TIMERS'
command -v systemctl >/dev/null 2>&1 || exit 0
ts() { case "$1" in @*) echo "$1" | cut -c2-;; ''|n/a|0) echo;; *) date -d "$1" +%s 2>/dev/null || echo;; esac; }
show() { systemctl show --timestamp=unix "$@" 2>/dev/null || systemctl show "$@" 2>/dev/null; }
{ systemctl list-units --type=timer --all --no-legend --plain --no-pager 2>/dev/null; systemctl list-unit-files --type=timer --no-legend --no-pager 2>/dev/null; } | awk '$1 ~ /\\.timer$/ {print $1}' | sort -u | while read -r t; do
  case "$t" in *@.timer) continue;; esac
  echo "@@T $t"
  show "$t" -p Unit -p Description -p ActiveState -p UnitFileState -p TimersCalendar -p TimersMonotonic -p Persistent --no-pager
  echo "NEXT=$(ts "$(show "$t" -p NextElapseUSecRealtime --value)")"
  echo "LAST=$(ts "$(show "$t" -p LastTriggerUSec --value)")"
  u=$(systemctl show -p Unit --value "$t" 2>/dev/null)
  [ -n "$u" ] || continue
  show "$u" -p Result -p ExecMainStatus -p ActiveState -p FragmentPath --no-pager | sed 's/^/S_/'
done
exit 0
`

/** the properties of a timer as `systemctl show` writes them */
type Properties = Record<string, string | undefined>

/** "OnCalendar=daily · OnBootSec=5min": the calendar and monotonic triggers of a timer */
export function timerSchedule(timer: Properties): string {
  const calendar = [...(timer.TimersCalendar || '').matchAll(/OnCalendar=([^;]+?)\s*;/g)].map(m => (m[1] ?? '').trim())
  const monotonic = [...(timer.TimersMonotonic || '').matchAll(/(On\w+?)(?:USec)?=([^;]+?)\s*;/g)].map(
    m => `${(m[1] ?? '').replace(/USec$/, '')}Sec=${(m[2] ?? '').trim()}`,
  )
  return [...calendar, ...monotonic].join(' · ')
}

/** the server's clock: "1700000000 +0130" and the user */
function clockOf(text: string): Pick<ScheduleSnapshot, 'now' | 'offset' | 'tz' | 'me'> {
  const [, now, tz = '', me = ''] = text.match(/^@@NOW\n(\d+) ([+-]\d{4})\n(.*)$/m) ?? []
  if (!now) throw new Error('Incomplete schedule snapshot')
  const sign = tz[0] === '-' ? -1 : 1
  const offset = sign * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(3, 5))) * 60
  return { now: Number(now), offset, tz, me: me.trim() }
}

/** the user's crontab (rc 127: no crontab command) and the system's */
function cronOf(text: string, me: string): Pick<ScheduleSnapshot, 'cron' | 'entries'> {
  const [, body = '', code] = text.match(/@@CRON\n([\s\S]*?)@@CRONRC (\d+)\n/) ?? []
  const rc = Number(code)
  const cron =
    code == null ? { available: false } : { available: rc !== 127, text: rc === 0 ? body.replace(/\n$/, '') : '' }
  const entries: CronEntry[] = parseCrontab(cron.text ?? '', { source: 'user' }).map(entry => ({ ...entry, user: me }))
  for (const [, file = '', content = ''] of text.matchAll(/^@@FILE (\S+)\n([\s\S]*?)(?=^@@(?:FILE|PERIODIC)\b)/gm))
    entries.push(...parseCrontab(content, { system: true, source: 'file', file }))
  return { cron, entries }
}

function periodicOf(text: string): PeriodicJob[] {
  const section = text.match(/@@PERIODIC\n([\s\S]*?)@@CRONSVC/)?.[1] ?? ''
  return section.split('\n').flatMap(line => {
    const [, period, file] = line.match(/^(hourly|daily|weekly|monthly) (\/\S+)$/) ?? []
    return period && file
      ? [{ id: 'periodic:' + file, source: 'periodic' as const, period, file, user: 'root', command: file }]
      : []
  })
}

function timerFields(timer: Properties): Omit<SystemdTimer, 'id' | 'source' | 'name' | ServiceField> {
  return {
    ...{ unit: timer.Unit || '', description: timer.Description || '', active: timer.ActiveState || '' },
    ...{ enabled: timer.UnitFileState || '', schedule: timerSchedule(timer), persistent: timer.Persistent === 'yes' },
    ...{ next: Number(timer.NEXT) || null, last: Number(timer.LAST) || null },
  }
}

type ServiceField = 'result' | 'status' | 'running' | 'fragment'

/** the last run of the service a timer starts */
function serviceFields(service: Properties): Pick<SystemdTimer, ServiceField> {
  return {
    result: service.Result || '',
    status: service.ExecMainStatus == null ? null : Number(service.ExecMainStatus),
    running: service.ActiveState === 'active' || service.ActiveState === 'activating',
    fragment: service.FragmentPath || '',
  }
}

/** a block "@@T name.timer": the timer's properties, then its service's (prefixed with S_) */
function timerOf(block: string): SystemdTimer | null {
  const [name = '', ...lines] = block.split('\n')
  const timer: Properties = {}
  const service: Properties = {}
  for (const line of lines) {
    const [, ofService, key, value] = line.match(/^(S_)?(\w+)=(.*)$/) ?? []
    if (key) (ofService ? service : timer)[key] = value
  }
  const id = name.trim()
  if (!/^[\w@:.\\-]+\.timer$/.test(id)) return null
  return { id: 'timer:' + id, source: 'timer', name: id, ...timerFields(timer), ...serviceFields(service) }
}

/** the output of SNAPSHOT -> the tasks of the server */
export function parse(out: string): ScheduleSnapshot {
  const text = String(out).replace(/\r/g, '')
  const clock = clockOf(text)
  const timers = (text.split('@@TIMERS\n')[1] ?? '')
    .split(/^@@T /m)
    .slice(1)
    .map(timerOf)
    .filter(timer => timer != null)
  return {
    ...clock,
    ...cronOf(text, clock.me),
    periodic: periodicOf(text),
    cronService: text.match(/@@CRONSVC\n([\w@.-]+\.service)\n/)?.[1] ?? '',
    timers,
  }
}

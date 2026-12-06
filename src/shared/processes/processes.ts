// The process explorer: Linux /proc + procps, no agent. One shell script takes a snapshot; this pure model reads it,
// computes the CPU between two snapshots and flags the processes worth a look (zombie, blocked, spike, growth).

export const SNAPSHOT = `
[ -r /proc/stat ] || { echo 'Process Explorer requires Linux /proc and procps.'; exit 1; }
export LC_ALL=C
printf '@@META\\n'
getconf CLK_TCK
cat /proc/uptime /proc/stat /proc/meminfo
printf '@@PS\\n'
ps -ww -eo pid=,ppid=,user:64=,stat=,rss=,etimes=,comm=,args= || exit 1
printf '@@TICKS\\n'
awk '{p=$1; sub(/^.*\\) /, ""); split($0,a," "); print p,a[12]+a[13],a[20]}' /proc/[0-9]*/stat 2>/dev/null
printf '@@GROUPS\\n'
awk '{print FILENAME " " $0}' /proc/[0-9]*/cgroup 2>/dev/null
exit 0
`

export interface ProcessAlert {
  key: 'zombie' | 'blocked' | 'spike' | 'high' | 'growth'
  ratio?: string
  seconds?: number
  size?: number
}

/** a process of a snapshot */
export interface ObservedProcess {
  pid: number
  ppid: number
  user: string
  /** ps state: R, S, D (blocked), Z (zombie)… */
  state: string
  rss: number
  /** seconds since it started */
  age: number
  name: string
  command: string
  ticks: number
  /** its start time in clock ticks: with the pid, its identity (a pid can be reused) */
  start: string
  service?: string
  container?: string
  /** % of one core since the previous snapshot; null on the first one (set by observe) */
  cpu: number | null
  alerts: ProcessAlert[]
}

export interface ObservedSnapshot {
  list: ObservedProcess[]
  /** clock ticks per second */
  hz: number
  uptime: number
  /** cpu time of the machine (all and idle), in ticks */
  total: number
  idle: number
  memTotal: number
  memUsed: number
  /** % of the whole machine since the previous snapshot (set by observe) */
  cpu: number | null
}

/** a point of a process's history */
export interface ProcessSample {
  ts: number
  cpu: number | null
  rss: number
}

export type ProcessIdentity = Pick<ObservedProcess, 'pid' | 'start'>

const ticksOf = (text: string): Map<number, { ticks: number; start: string }> =>
  new Map(
    text
      .trim()
      .split('\n')
      .map(line => line.split(/\s+/))
      .map(([pid, ticks, start]) => [Number(pid), { ticks: Number(ticks), start: start ?? '' }]),
  )

/** pid -> its systemd service and container, from /proc/<pid>/cgroup */
function groupsOf(text: string): Map<number, { service: string; container: string }> {
  const groups = new Map<number, { service: string; container: string }>()
  for (const line of text.split('\n')) {
    const [, pid, path = ''] = line.match(/^\/proc\/(\d+)\/cgroup \d+:[^:]*:(.*)$/) ?? []
    if (!pid) continue
    const group = groups.get(+pid) ?? { service: '', container: '' }
    group.service ||= path.match(/(?:^|\/)([^/]+\.service)(?:\/|$)/)?.[1] ?? ''
    group.container ||= path.match(/(?:docker[-/]|cri-containerd-)([a-f0-9]{64})/)?.[1] ?? ''
    groups.set(+pid, group)
  }
  return groups
}

const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/

function processesOf(ps: string, ticks: ReturnType<typeof ticksOf>, groups: ReturnType<typeof groupsOf>) {
  const list: ObservedProcess[] = []
  for (const line of ps.split('\n')) {
    const [, pid = '', ppid, user = '', state = '', rss, age, name = '', command = ''] = line.match(PS_LINE) ?? []
    const times = ticks.get(+pid)
    if (!times) continue // exited between ps and /proc
    list.push({
      pid: +pid,
      ppid: Number(ppid),
      user,
      state,
      rss: Number(rss) * 1024,
      age: Number(age),
      name,
      command,
      ...times,
      ...groups.get(+pid),
      cpu: null,
      alerts: [],
    })
  }
  return list
}

function machine(meta: string): Pick<ObservedSnapshot, 'total' | 'idle' | 'memTotal' | 'memUsed'> {
  const cpu = (meta.match(/^cpu\s+(.+)$/m)?.[1] ?? '').trim().split(/\s+/).map(Number).slice(0, 8)
  const memory = (key: string): number =>
    Number(meta.match(new RegExp('^' + key + ':\\s+(\\d+)', 'm'))?.[1] ?? 0) * 1024
  return {
    total: cpu.reduce((sum, n) => sum + n, 0),
    idle: (cpu[3] ?? 0) + (cpu[4] ?? 0),
    memTotal: memory('MemTotal'),
    memUsed: memory('MemTotal') - memory('MemAvailable'),
  }
}

/** the output of SNAPSHOT -> the processes and the machine's counters */
export function parse(out: string): ObservedSnapshot {
  const parts = out.split(/^@@(?:META|PS|TICKS|GROUPS)\n/m)
  if (parts.length !== 5) throw new Error('Incomplete process snapshot')
  const [, meta = '', ps = '', ticks = '', groups = ''] = parts
  const [clock, uptimeLine] = meta.trim().split('\n')
  const hz = Number(clock)
  const uptime = parseFloat(uptimeLine ?? '')
  if (!(hz > 0) || !Number.isFinite(uptime)) throw new Error('Invalid process clock')
  const list = processesOf(ps, ticksOf(ticks), groupsOf(groups))
  return { list, hz, uptime, ...machine(meta), cpu: null }
}

export const identity = (process: ProcessIdentity): string => `${process.pid}:${process.start}`

const HISTORY_SECONDS = 300
const average = (samples: ProcessSample[]): number =>
  samples.reduce((sum, sample) => sum + (sample.cpu ?? 0), 0) / samples.length

function cpuAlert(process: ObservedProcess, history: ProcessSample[], uptime: number): ProcessAlert | null {
  const cpu = process.cpu ?? 0
  const baseline = history.filter(sample => sample.cpu != null)
  const usual = Math.max(1, average(baseline))
  if (baseline.length >= 5 && cpu >= 20 && cpu >= usual * 3)
    return { key: 'spike', ratio: (cpu / usual).toFixed(1), seconds: Math.round(uptime - (baseline[0]?.ts ?? 0)) }
  return cpu >= 80 ? { key: 'high' } : null
}

function alertsOf(process: ObservedProcess, history: ProcessSample[], uptime: number): ProcessAlert[] {
  const alerts: ProcessAlert[] = []
  if (process.state.startsWith('Z')) alerts.push({ key: 'zombie' })
  if (process.state.startsWith('D')) alerts.push({ key: 'blocked' })
  const cpu = cpuAlert(process, history, uptime)
  if (cpu) alerts.push(cpu)
  const first = history[0]
  const growth = first ? process.rss - first.rss : 0
  if (history.length >= 5 && first && growth >= 32 * 1024 * 1024 && process.rss >= first.rss * 1.25)
    alerts.push({ key: 'growth', size: growth })
  return alerts
}

function machineCpu(snapshot: ObservedSnapshot, previous: ObservedSnapshot | null): number | null {
  if (!previous || snapshot.total <= previous.total) return null
  const busy = 1 - (snapshot.idle - previous.idle) / (snapshot.total - previous.total)
  return Math.max(0, Math.min(100, 100 * busy))
}

/** adds cpu and alerts to the processes, from the previous snapshot and the histories (updated in place) */
export function observe(
  snapshot: ObservedSnapshot,
  previous: ObservedSnapshot | null,
  histories: Map<string, ProcessSample[]> = new Map(),
): ObservedSnapshot {
  const elapsed = previous ? snapshot.uptime - previous.uptime : 0
  const before = new Map((previous?.list ?? []).map(process => [identity(process), process]))
  const live = new Set<string>()
  for (const process of snapshot.list) {
    const key = identity(process)
    const old = before.get(key)
    live.add(key)
    process.cpu = old && elapsed > 0 ? Math.max(0, ((process.ticks - old.ticks) / snapshot.hz / elapsed) * 100) : null
    const history = (histories.get(key) ?? []).filter(sample => snapshot.uptime - sample.ts <= HISTORY_SECONDS)
    process.alerts = alertsOf(process, history, snapshot.uptime)
    history.push({ ts: snapshot.uptime, cpu: process.cpu, rss: process.rss })
    histories.set(key, history.slice(-61))
  }
  for (const key of histories.keys()) if (!live.has(key)) histories.delete(key)
  snapshot.cpu = machineCpu(snapshot, previous)
  return snapshot
}

export interface ProcessGroup {
  name: string
  list: ObservedProcess[]
  cpu: number
  rss: number
  alerts: number
}

/** the top ancestor of a process (below init) */
function rootOf(process: ObservedProcess, byPid: Map<number, ObservedProcess>): string {
  let top = process
  const seen = new Set([top.pid])
  for (
    let parent = byPid.get(top.ppid);
    top.ppid > 1 && parent && !seen.has(parent.pid);
    parent = byPid.get(top.ppid)
  ) {
    top = parent
    seen.add(top.pid)
  }
  return `${top.name} · ${top.pid}`
}

const GROUP_KEYS: Record<string, (process: ObservedProcess, byPid: Map<number, ObservedProcess>) => string> = {
  user: process => process.user,
  service: process => process.service || '—',
  container: process => process.container?.slice(0, 12) || '—',
  tree: rootOf,
}

/** the processes by user, service, container, tree or name; the groups with alerts and the busiest first */
export function group(list: ObservedProcess[], mode: string): ProcessGroup[] {
  const byPid = new Map(list.map(process => [process.pid, process]))
  const keyOf = GROUP_KEYS[mode] ?? ((process: ObservedProcess) => process.name)
  const groups = new Map<string, ProcessGroup>()
  for (const process of list) {
    const key = keyOf(process, byPid)
    const found = groups.get(key) ?? { name: key, list: [], cpu: 0, rss: 0, alerts: 0 }
    groups.set(key, found)
    found.list.push(process)
    found.cpu += process.cpu ?? 0
    found.rss += process.rss
    found.alerts += process.alerts.length
  }
  return [...groups.values()].sort((a, b) => b.alerts - a.alerts || b.cpu - a.cpu || b.rss - a.rss)
}

/** the pid of a process sent by the interface, checked */
export function target(process: Partial<ProcessIdentity> | null | undefined): number {
  const { pid, start } = process ?? {}
  if (!Number.isSafeInteger(pid) || (pid as number) <= 0 || typeof start !== 'string' || !/^\d+$/.test(start))
    throw new Error('Invalid process identity')
  return pid as number
}

/** shell lines that stop unless the pid is still the same process (same start time) */
export function guard(process: ProcessIdentity): string {
  const pid = target(process)
  return `s=$(cat /proc/${pid}/stat) || exit 1\ns=\${s##*) }\nset -- $s\nshift 19\n[ "$1" = '${process.start}' ] || { echo 'Process exited or PID reused'; exit 1; }\n`
}

export function signal(process: ProcessIdentity, sig: string): string {
  if (process?.pid === 1) throw new Error('PID 1 is protected')
  if (!['TERM', 'KILL'].includes(sig)) throw new Error('Invalid signal')
  return guard(process) + `kill -${sig} ${process.pid}\n`
}

/** the script of the detail panel: working folder, full command, listening ports, cgroup, restarts of its service */
export function details(process: ProcessIdentity): string {
  const pid = process.pid
  return (
    guard(process) +
    `
export LC_ALL=C
printf '@@CWD\\n'
readlink /proc/${pid}/cwd 2>/dev/null || true
printf '@@COMMAND\\n'
tr '\\000' ' ' < /proc/${pid}/cmdline 2>/dev/null
printf '\\n@@PORTS\\n'
if command -v ss >/dev/null; then
 ss -lntup 2>&1 | awk 'NR==1 || /pid=${pid},/'
else echo 'ss unavailable'; fi
printf '@@CGROUP\\n'
cat /proc/${pid}/cgroup 2>/dev/null || true
printf '@@RESTARTS\\n'
unit=$(sed -n 's|.*[/]\\([^/]*\\.service\\).*|\\1|p' /proc/${pid}/cgroup 2>/dev/null | head -n 1)
if [ -n "$unit" ] && command -v systemctl >/dev/null; then systemctl show "$unit" -p NRestarts --value 2>/dev/null; fi
exit 0
`
  )
}

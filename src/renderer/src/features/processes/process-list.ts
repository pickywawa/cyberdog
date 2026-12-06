// What the processes panel lists: the search, the filters, the sort and the groups (pure functions).
import type { Translate } from '../../i18n'
import type { ObservedProcess, ProcessSample } from '../../services/shared-modules'

export type ProcessMode = 'name' | 'tree' | 'user' | 'service' | 'container' | 'individual'
export type ProcessFilter = 'all' | 'alerts' | 'cpu' | 'memory' | 'zombies'
export type ProcessSort = 'interesting' | 'cpu' | 'memory'

export const MODES: ProcessMode[] = ['name', 'tree', 'user', 'service', 'container', 'individual']
export const FILTERS: ProcessFilter[] = ['all', 'alerts', 'cpu', 'memory', 'zombies']
export const SORTS: ProcessSort[] = ['interesting', 'cpu', 'memory']

export interface ListOptions {
  query: string
  filter: ProcessFilter
  sort: ProcessSort
}

export interface ProcessGroup {
  name: string
  list: ObservedProcess[]
  cpu: number
  rss: number
  alerts: number
  /** some process of the group has a CPU figure (not the first snapshot) */
  measured: boolean
}

const BIG_MEMORY = 256 * 1024 * 1024

const FILTER_TESTS: Record<ProcessFilter, (process: ObservedProcess) => boolean> = {
  all: () => true,
  alerts: process => process.alerts.length > 0,
  cpu: process => (process.cpu ?? 0) >= 20,
  memory: process => process.rss >= BIG_MEMORY,
  zombies: process => process.state.startsWith('Z'),
}

export function processMatches(process: ObservedProcess, { query, filter }: Pick<ListOptions, 'query' | 'filter'>) {
  const text = [process.name, process.pid, process.user, process.command, process.service, process.container]
  return (!query || text.join(' ').toLowerCase().includes(query.toLowerCase())) && FILTER_TESTS[filter](process)
}

const byCpu = (a: ObservedProcess, b: ObservedProcess): number => (b.cpu ?? 0) - (a.cpu ?? 0)
const byMemory = (a: ObservedProcess, b: ObservedProcess): number => b.rss - a.rss
/** the processes with alerts first, then the busiest */
const byInterest = (a: ObservedProcess, b: ObservedProcess): number =>
  b.alerts.length - a.alerts.length || byCpu(a, b) || byMemory(a, b)

export const PROCESS_ORDER: Record<ProcessSort, (a: ObservedProcess, b: ObservedProcess) => number> = {
  interesting: byInterest,
  cpu: byCpu,
  memory: byMemory,
}

const GROUP_ORDER: Record<ProcessSort, (a: ProcessGroup, b: ProcessGroup) => number> = {
  interesting: (a, b) => b.alerts - a.alerts || b.cpu - a.cpu || b.rss - a.rss,
  cpu: (a, b) => b.cpu - a.cpu,
  memory: (a, b) => b.rss - a.rss,
}

export function shownProcesses(list: ObservedProcess[], options: ListOptions): ObservedProcess[] {
  return list.filter(process => processMatches(process, options)).sort(PROCESS_ORDER[options.sort])
}

/** groups made from the whole list (a tree keeps its root), then filtered; the empty ones are left out */
export function shownGroups(groups: Array<{ name: string; list: ObservedProcess[] }>, options: ListOptions) {
  return groups
    .map(group => {
      const list = shownProcesses(group.list, options)
      return {
        name: group.name,
        list,
        cpu: list.reduce((sum, process) => sum + (process.cpu ?? 0), 0),
        rss: list.reduce((sum, process) => sum + process.rss, 0),
        alerts: list.reduce((sum, process) => sum + process.alerts.length, 0),
        measured: list.some(process => process.cpu != null),
      }
    })
    .filter(group => group.list.length > 0)
    .sort(GROUP_ORDER[options.sort])
}

export const percentText = (value: number | null | undefined): string => (value == null ? '—' : value.toFixed(1) + '%')

/** the sections of the details script (@@CWD, @@COMMAND…) */
export interface ProcessDetails {
  cwd: string
  command: string
  ports: string
  cgroup: string
  restarts: string
}

export function parseDetails(raw: string): ProcessDetails {
  const section = (key: string): string =>
    raw
      .split('@@' + key + '\n')[1]
      ?.split(/@@[A-Z]+\n/)[0]
      ?.trim() ?? ''
  return {
    cwd: section('CWD'),
    command: section('COMMAND'),
    ports: section('PORTS'),
    cgroup: section('CGROUP'),
    restarts: section('RESTARTS'),
  }
}

const ROLES: Array<[RegExp, string]> = [
  [/nginx|apache|httpd|caddy/, 'web'],
  [/postgres|mysql|mariadb|redis|mongo/, 'database'],
  [/node|java|python|ruby|php|gunicorn|uvicorn/, 'runtime'],
  [/sshd/, 'ssh'],
  [/systemd|init/, 'system'],
]

export const roleOf = (name: string): string =>
  ROLES.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? 'unknown'

interface DiagnosisText {
  t: Translate
  size(bytes: number): string
  age(seconds: number): string
  alert(alert: ObservedProcess['alerts'][number]): string
}

/** "Understand": what the process probably is, its resources, its alerts and what to check */
export function diagnosis(process: ObservedProcess, details: ProcessDetails | null, text: DiagnosisText): string {
  const p = (key: string, vars?: Record<string, unknown>) => text.t('proc.' + key, vars)
  const role = roleOf(process.name)
  const resources = { cpu: percentText(process.cpu), memory: text.size(process.rss), age: text.age(process.age) }
  return [
    p('role.' + role),
    p('resources', resources),
    ...process.alerts.map(text.alert),
    ...(Number(details?.restarts) >= 3 ? [p('restarts', { n: details?.restarts })] : []),
    p('checks'),
    ...(process.state.startsWith('Z') ? [p('zombieHelp')] : []),
    ...(role === 'ssh' || role === 'system' ? [p('critical')] : []),
  ].join('\n\n')
}

/** the points of a 240×48 line chart of the last 5 minutes, and the range of the values */
export function chartOf(
  history: ProcessSample[],
  key: 'cpu' | 'rss',
): { points: string; min: number; max: number } | null {
  const values = history.map(sample => sample[key]).filter((value): value is number => value != null)
  if (!values.length) return null
  const max = Math.max(0, ...values)
  const scale = Math.max(1, max)
  const step = 240 / Math.max(1, values.length - 1)
  const points = values.map((value, index) => `${index * step},${42 - (value / scale) * 38}`).join(' ')
  return { points, min: Math.min(...values), max }
}

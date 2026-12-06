import { describe, expect, it } from 'vitest'
import {
  chartOf,
  parseDetails,
  roleOf,
  shownGroups,
  shownProcesses,
} from '../../../src/renderer/src/features/processes/process-list'
import type { ObservedProcess } from '../../../src/renderer/src/services/shared-modules'

const proc = (pid: number, name: string, extra: Partial<ObservedProcess> = {}): ObservedProcess => ({
  pid,
  ppid: 1,
  user: 'root',
  state: 'S',
  rss: 1024,
  age: 60,
  name,
  command: '/usr/bin/' + name,
  ticks: 0,
  start: '100',
  cpu: 0,
  alerts: [],
  ...extra,
})

describe('process list', () => {
  const list = [
    proc(10, 'nginx', { cpu: 5 }),
    proc(11, 'postgres', { cpu: 30, rss: 512 * 1024 * 1024 }),
    proc(12, 'zombie', { state: 'Z', alerts: [{ key: 'zombie' }] }),
  ]

  it('searches, filters and sorts', () => {
    const names = (options: Parameters<typeof shownProcesses>[1]) => shownProcesses(list, options).map(p => p.name)
    expect(names({ query: '', filter: 'all', sort: 'interesting' })).toEqual(['zombie', 'postgres', 'nginx'])
    expect(names({ query: '', filter: 'all', sort: 'cpu' })).toEqual(['postgres', 'nginx', 'zombie'])
    expect(names({ query: 'NGI', filter: 'all', sort: 'cpu' })).toEqual(['nginx'])
    expect(names({ query: '', filter: 'cpu', sort: 'cpu' })).toEqual(['postgres'])
    expect(names({ query: '', filter: 'memory', sort: 'cpu' })).toEqual(['postgres'])
    expect(names({ query: '', filter: 'zombies', sort: 'cpu' })).toEqual(['zombie'])
  })

  it('sums the groups after filtering and drops the empty ones', () => {
    const groups = shownGroups(
      [
        { name: 'web', list: [list[0] as ObservedProcess] },
        { name: 'db', list: [list[1] as ObservedProcess, list[2] as ObservedProcess] },
      ],
      { query: '', filter: 'cpu', sort: 'cpu' },
    )
    expect(groups.map(group => [group.name, group.list.length, group.cpu])).toEqual([['db', 1, 30]])
  })

  it('reads the sections of the details script', () => {
    const raw = '@@CWD\n/srv/app\n@@COMMAND\nnode server.js\n@@PORTS\n\n@@CGROUP\n0::/x\n@@RESTARTS\n4\n'
    expect(parseDetails(raw)).toEqual({
      cwd: '/srv/app',
      command: 'node server.js',
      ports: '',
      cgroup: '0::/x',
      restarts: '4',
    })
  })

  it('guesses the role of a process and draws its history', () => {
    expect(roleOf('postgres')).toBe('database')
    expect(roleOf('mystery')).toBe('unknown')
    expect(chartOf([], 'cpu')).toBeNull()
    expect(
      chartOf(
        [
          { ts: 0, cpu: null, rss: 1 },
          { ts: 5, cpu: 50, rss: 2 },
        ],
        'cpu',
      ),
    ).toEqual({ points: '0,4', min: 50, max: 50 })
  })
})

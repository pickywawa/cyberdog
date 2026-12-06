import { describe, expect, it } from 'vitest'
import {
  healthAlerts,
  levelOf,
  uniqueDisks,
  uptimeText,
  type Disk,
  type Health,
} from '../../../src/renderer/src/features/dashboard/health'

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)
const disk = (mount: string, pct: number, fs = '/dev/sda1'): Disk => ({
  fs,
  size: 100,
  used: pct,
  avail: 100 - pct,
  pct,
  mount,
})

describe('health', () => {
  it('levels a percentage against its thresholds', () => {
    expect(levelOf(10, 80, 90)).toBe('ok')
    expect(levelOf(85, 80, 90)).toBe('warn')
    expect(levelOf(90, 80, 90)).toBe('crit')
  })

  it('writes an uptime with its two largest units', () => {
    expect(uptimeText(90061, t)).toBe('1time.d 1time.h')
    expect(uptimeText(3660, t)).toBe('1time.h 1time.m')
    expect(uptimeText(120, t)).toBe('2time.m')
  })

  it('keeps one line per volume, with its shortest mount point', () => {
    const disks = [disk('/var/lib/docker', 5), disk('/', 5), disk('/data', 5, '/dev/sdb1')]
    expect(uniqueDisks(disks).map(d => d.mount)).toEqual(['/', '/data'])
  })

  it('alerts on full disks, CPU, memory and load', () => {
    const health: Health = {
      latencyMs: 10,
      ts: 0,
      cpu: 96,
      cores: 2,
      load: [3.5],
      mem: { total: 100, used: 91, swapTotal: 0, swapUsed: 0 },
      disks: [disk('/', 92), disk('/data', 50, '/dev/sdb1')],
    }
    expect(healthAlerts(health, t).map(alert => [alert.text.split(' ')[0], alert.level])).toEqual([
      ['dash.alert.disk_crit', 'crit'],
      ['dash.alert.cpu', 'crit'],
      ['dash.alert.ram', 'warn'],
      ['dash.alert.load', 'warn'],
    ])
  })
})

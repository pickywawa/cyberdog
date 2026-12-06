import type { ScheduleSnapshot } from '@shared/ops/types'
import { describe, expect, it } from 'vitest'
import {
  nextText,
  relativeTime,
  scheduleItems,
  serverWall,
  shownItems,
} from '../../../src/renderer/src/features/schedules/schedule-items'

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)

// Monday 2026-01-05 10:00 UTC
const NOW = Date.UTC(2026, 0, 5, 10, 0) / 1000

const snapshot: ScheduleSnapshot = {
  now: NOW,
  offset: 3600,
  tz: '+0100',
  me: 'admin',
  cron: { available: true },
  entries: [
    {
      id: 'user::0',
      source: 'user',
      file: null,
      line: 0,
      raw: '0 12 * * * backup',
      disabled: false,
      name: 'Backup',
      labelLine: null,
      env: {},
      schedule: '0 12 * * *',
      user: 'admin',
      command: 'backup',
    },
    {
      id: 'user::1',
      source: 'user',
      file: null,
      line: 1,
      raw: 'bad line',
      disabled: true,
      name: '',
      labelLine: null,
      env: {},
      schedule: '0 1 * * *',
      user: 'admin',
      command: 'cleanup',
    },
  ],
  periodic: [
    {
      id: 'periodic:/etc/cron.daily/dpkg',
      source: 'periodic',
      period: 'daily',
      file: '/etc/cron.daily/dpkg',
      user: 'root',
      command: '/etc/cron.daily/dpkg',
    },
  ],
  cronService: 'cron.service',
  timers: [
    {
      id: 'timer:apt.timer',
      source: 'timer',
      name: 'apt.timer',
      unit: 'apt.service',
      description: 'Daily apt',
      active: 'active',
      enabled: 'enabled',
      schedule: 'daily',
      persistent: true,
      next: NOW + 600,
      last: null,
      result: 'exit-code',
      status: 1,
      running: false,
      fragment: '',
    },
  ],
}

describe('schedule items', () => {
  const wall = serverWall(snapshot, 0, 0)
  const items = scheduleItems(snapshot, wall, t, 'en')

  it('reads the server wall clock from the snapshot', () => {
    expect(wall).toBe((NOW + 3600) * 1000)
  })

  it('lists crontab lines, periodic scripts and timers', () => {
    expect(items.map(item => [item.title, item.kind, item.editable])).toEqual([
      ['Backup', 'cron', true],
      ['cleanup', 'cron', true],
      ['dpkg', 'cron', false],
      ['apt', 'timer', false],
    ])
    // 11:00 wall time: the backup runs at 12:00
    expect(items[0]?.next).toBe(wall + 3600 * 1000)
    expect(items[1]?.next).toBeNull()
  })

  it('puts the failed first, the disabled last, and sorts by next run', () => {
    expect(shownItems(items, 'all', '').map(item => item.title)).toEqual(['apt', 'Backup', 'dpkg', 'cleanup'])
    expect(shownItems(items, 'cron', 'back').map(item => item.title)).toEqual(['Backup'])
    expect(shownItems(items, 'failed', '').map(item => item.title)).toEqual(['apt'])
  })

  it('says when a task runs next', () => {
    expect(relativeTime(wall + 30_000, wall, t)).toBe('cron.soon')
    expect(nextText(items[1] as (typeof items)[number], wall, t)).toBe('cron.disabled')
    expect(nextText(items[2] as (typeof items)[number], wall, t)).toBe('—')
  })
})

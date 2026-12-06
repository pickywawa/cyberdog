// What the health panel shows of a check: levels of the gauges, the alerts, the disks (pure functions).
import type { HealthReport } from '@shared/ops/types'
import type { Translate } from '../../i18n'

export type Level = 'ok' | 'warn' | 'crit'

export interface Disk {
  fs: string
  size: number
  used: number
  avail: number
  pct: number
  mount: string
}

/** the fields the health script reports (see main/features/health/health.js) */
export interface Health extends HealthReport {
  hostname?: string
  kernel?: string
  os?: string
  uptime?: number
  load?: number[]
  cores?: number
  cpu?: number
  mem?: { total: number; used: number; swapTotal: number; swapUsed: number }
  disks: Disk[]
}

export interface Alert {
  level: Level
  text: string
}

export function levelOf(pct: number, warn: number, crit: number): Level {
  if (pct >= crit) return 'crit'
  return pct >= warn ? 'warn' : 'ok'
}

export function uptimeText(seconds: number, t: Translate): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days) return `${days}${t('time.d')} ${hours}${t('time.h')}`
  if (hours) return `${hours}${t('time.h')} ${minutes}${t('time.m')}`
  return `${minutes}${t('time.m')}`
}

export const msText = (ms: number | undefined | null): string => (ms == null ? '—' : `${ms} ms`)

/** the same volume mounted several times (bind mounts): one line, with its shortest mount point */
export function uniqueDisks(disks: Disk[]): Disk[] {
  const byVolume = new Map<string, Disk>()
  for (const disk of [...disks].sort((a, b) => a.mount.length - b.mount.length)) {
    const key = disk.fs + disk.size
    if (!byVolume.has(key)) byVolume.set(key, disk)
  }
  return [...byVolume.values()]
}

export const ramPercent = (health: Health): number | null =>
  health.mem ? (health.mem.used / health.mem.total) * 100 : null

export const loadPercent = (health: Health): number | null =>
  health.load?.[0] != null && health.cores ? (health.load[0] / health.cores) * 100 : null

function diskAlerts(health: Health, t: Translate): Alert[] {
  return uniqueDisks(health.disks)
    .filter(disk => disk.pct >= 80)
    .map(disk => {
      const crit = disk.pct >= 90
      return {
        level: crit ? 'crit' : 'warn',
        text: t(crit ? 'dash.alert.disk_crit' : 'dash.alert.disk_warn', { mount: disk.mount, pct: disk.pct }),
      }
    })
}

function loadAlert(health: Health, t: Translate): Alert[] {
  const load = health.load?.[0]
  const cores = health.cores
  if (load == null || !cores || load < cores * 1.5) return []
  return [{ level: load >= cores * 3 ? 'crit' : 'warn', text: t('dash.alert.load', { load, n: cores }) }]
}

/** the alerts of a check: disks nearly full, CPU, memory, load (the critical ones first) */
export function healthAlerts(health: Health, t: Translate): Alert[] {
  const alerts = diskAlerts(health, t)
  const cpu = health.cpu
  if (cpu != null && cpu >= 90)
    alerts.push({ level: cpu >= 95 ? 'crit' : 'warn', text: t('dash.alert.cpu', { pct: cpu }) })
  const ram = ramPercent(health)
  if (ram != null && ram >= 90)
    alerts.push({ level: ram >= 95 ? 'crit' : 'warn', text: t('dash.alert.ram', { pct: Math.round(ram) }) })
  return [...alerts, ...loadAlert(health, t)]
}

export const criticalFirst = (alerts: Alert[]): Alert[] =>
  [...alerts].sort((a, b) => (a.level === 'crit' ? 0 : 1) - (b.level === 'crit' ? 0 : 1))

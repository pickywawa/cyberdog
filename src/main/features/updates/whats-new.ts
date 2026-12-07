// The "What's new" tab: opened on the first launch of a newer version, whether the update installed itself or not.
// settings.lastVersion is the version that last ran, settings.installedOn the day it first ran (local YYYY-MM-DD).

const parse = (v: unknown): number[] | null => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''))
  return m ? m.slice(1).map(Number) : null
}

export function isNewer(a: unknown, b: unknown): boolean {
  const x = parse(a)
  const y = parse(b)
  if (!x || !y) return false
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && (x[i] as number) > (y[i] as number)
}

const pad = (n: number) => String(n).padStart(2, '0')
export const localDate = (d = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export interface LaunchInput {
  lastVersion?: string
  current: string
  /** Cyberdog ran on this computer before versions recorded lastVersion (its settings or window state were already
   * saved), so a missing lastVersion means an update rather than a new installation */
  existingUser?: boolean
  today?: string
}

export interface Launch {
  show: boolean
  /** the settings to save, null when nothing changed */
  patch: { lastVersion: string; installedOn: string } | null
}

export function versionLaunch({ lastVersion, current, existingUser, today = localDate() }: LaunchInput): Launch {
  if (lastVersion === current) return { show: false, patch: null }
  const show = lastVersion ? isNewer(current, lastVersion) : !!existingUser
  return { show, patch: { lastVersion: current, installedOn: today } }
}

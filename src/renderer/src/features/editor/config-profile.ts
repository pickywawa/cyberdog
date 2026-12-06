// A configuration file the editor knows (nginx, Apache, sshd, HAProxy, Caddy, systemd units, Docker Compose, sudoers):
// its profile, the state of its service and the result of the last action (config-actions.ts runs them).
import { t } from '../../i18n'
import * as configProfiles from '@shared/editor/config-profiles'
import type { ConfigProblem, ConfigProfile } from '@shared/editor/config-profiles'

export interface ConfigStatus {
  unit: string
  state: string
}

export interface ConfigResult {
  action: string
  code: number
  out: string
  problems: ConfigProblem[]
  title: string
}

export interface ConfigState {
  profile: ConfigProfile
  /** the action running, 'apply' for the whole "Save and apply" */
  busy: string | null
  /** null: not asked yet; false: no service found */
  status: ConfigStatus | false | null
  result: ConfigResult | null
  /** the output of the last action is shown */
  open: boolean
  /** the last action failed: the previous version can be put back */
  failed: boolean
}

export const cft = (key: string, vars?: Record<string, unknown>): string => t('cfg.' + key, vars)
export const actionLabel = (action: string): string => cft('a.' + action)

export function newConfig(path: string): ConfigState | null {
  const profile = configProfiles.profileFor(path)
  return profile && { profile, busy: null, status: null, result: null, open: false, failed: false }
}

/** the output of the last action, shown or hidden */
export const toggleOutput = (config: ConfigState): void => void (config.open = !config.open)

export const configActions = (config: ConfigState): string[] => configProfiles.actionsOf(config.profile)

/** the dot of the service: running (or every container up), stopped, or something in between */
export function statusLevel(status: ConfigStatus | false | null): 'idle' | 'ok' | 'crit' | 'warn' {
  if (!status) return 'idle'
  const { state } = status
  if (state === 'active' || (/^(\d+)\/\1$/.test(state) && state !== '0/0')) return 'ok'
  return /^(failed|inactive)$/.test(state) || /^0\//.test(state) ? 'crit' : 'warn'
}

// The updates of the system packages of each server tab: checked when the health panel opens (then at most every
// half hour, or with its refresh button, since dnf may download its metadata), installed with one button (as root).
import type { PackageUpdates } from '@shared/ops/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { notifyDone } from '../notifications/notify'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import type { Alert } from './health'

export interface PackagesState {
  report: PackageUpdates | null
  checking: boolean
  upgrading: boolean
  error: string | null
}

export const packagesOf = perSession<PackagesState>(() => ({
  report: null,
  checking: false,
  upgrading: false,
  error: null,
}))

/** a report older than this is checked again when the panel opens */
const STALE = 30 * 60 * 1000

export async function checkPackages(session: ServerSession, { force = false } = {}): Promise<void> {
  const state = packagesOf(session)
  if (state.checking || state.upgrading) return
  if (!force && state.report && Date.now() - state.report.ts < STALE) return
  state.checking = true
  try {
    state.report = await api.invoke('pkg:check', await connectionId(session.connection))
    state.error = null
  } catch (error) {
    state.error = errorText(error)
  } finally {
    state.checking = false
  }
}

/** "23 updates, 4 of them security" */
export function updatesText(report: PackageUpdates): string {
  if (!report.count) return t('pkg.none')
  const count = t('pkg.count', { n: report.count })
  return report.security ? t('pkg.with_security', { count, n: report.security }) : count
}

export async function upgradePackages(session: ServerSession): Promise<void> {
  const state = packagesOf(session)
  const manager = state.report?.manager
  if (!manager || state.upgrading) return
  const server = session.server.name || session.server.host
  const message = t('pkg.confirm', { server, manager })
  if (!(await confirmChoice(t('pkg.install'), message, t('pkg.install'), t('btn.cancel')))) return
  state.upgrading = true
  const started = Date.now()
  let failed = false
  try {
    await api.invoke('pkg:upgrade', await connectionId(session.connection), manager)
    toast(t('pkg.installed', { server }))
  } catch (error) {
    failed = true
    toast(t('pkg.failed', { error: errorText(error) }), true, 8000)
  } finally {
    state.upgrading = false
  }
  notifyDone(t('pkg.install'), t(failed ? 'pkg.failed_short' : 'pkg.installed', { server }), started)
  await checkPackages(session, { force: true })
}

/** the alerts of the health panel: security updates waiting, a reboot needed */
export function packageAlerts(session: ServerSession): Alert[] {
  const report = packagesOf(session).report
  if (!report) return []
  const alerts: Alert[] = []
  if (report.security) alerts.push({ level: 'warn', text: t('pkg.alert_security', { n: report.security }) })
  if (report.reboot) alerts.push({ level: 'warn', text: t('pkg.alert_reboot') })
  return alerts
}

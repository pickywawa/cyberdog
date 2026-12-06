// The health checks of each server tab: the last report, and the history of the last 40 checks (kept while the tab
// is open, even with the panel closed). Other features add their alerts (certificates about to expire).
import { shallowRef } from 'vue'
import { t } from '../../i18n'
import { errorText } from '../../ui/errors'
import { api } from '../../services/api'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import { criticalFirst, healthAlerts, type Alert, type Health } from './health'

export interface HealthCheck {
  ts: number
  ok: boolean
  ms?: number
}

export interface DashboardState {
  status: 'checking' | 'online' | 'offline'
  data: Health | null
  error: string | null
  history: HealthCheck[]
  last: number | null
  busy: boolean
}

export const dashboardOf = perSession<DashboardState>(() => ({
  status: 'checking',
  data: null,
  error: null,
  history: [],
  last: null,
  busy: false,
}))

export async function checkHealth(session: ServerSession): Promise<void> {
  const state = dashboardOf(session)
  if (state.busy) return
  state.busy = true
  const ts = Date.now()
  try {
    state.data = (await api.invoke('health:check', await connectionId(session.connection))) as Health
    state.status = 'online'
    state.error = null
    state.history = [...state.history, { ts, ok: true, ms: state.data.latencyMs }].slice(-40)
  } catch (error) {
    state.status = 'offline'
    state.error = errorText(error)
    state.history = [...state.history, { ts, ok: false }].slice(-40)
  } finally {
    state.last = ts
    state.busy = false
  }
}

type AlertSource = (session: ServerSession) => Alert[]

const alertSources = shallowRef<AlertSource[]>([])

/** alerts another feature shows in the health panel */
export function addHealthAlerts(source: AlertSource): void {
  alertSources.value = [...alertSources.value, source]
}

export function alertsOf(session: ServerSession): Alert[] {
  const state = dashboardOf(session)
  const alerts: Alert[] = []
  if (state.status === 'offline')
    alerts.push({ level: 'crit', text: t('dash.alert.offline', { error: state.error ?? '' }) })
  if (state.data) alerts.push(...healthAlerts(state.data, t))
  for (const source of alertSources.value) alerts.push(...source(session))
  return criticalFirst(alerts)
}

// The systemd services of each server tab: the list (refreshed every 10 seconds while shown), its filter, and the
// actions on a unit (anything but start is confirmed).
import type { ServiceAction, ServiceUnit } from '@shared/ops/types'
import { markRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'

export type ServiceFilter = 'all' | 'running' | 'failed' | 'stopped'

export const SERVICE_FILTERS: Record<ServiceFilter, (unit: ServiceUnit) => boolean> = {
  all: () => true,
  running: unit => unit.active === 'active',
  failed: unit => unit.active === 'failed',
  stopped: unit => unit.active !== 'active' && unit.active !== 'failed',
}

export interface ServicesState {
  list: ServiceUnit[]
  filter: ServiceFilter
  query: string
  /** units with an action running */
  busy: Set<string>
  error: string | null
  loaded: boolean
}

export const servicesOf = perSession<ServicesState>(() => ({
  list: markRaw([]),
  filter: 'all',
  query: '',
  busy: new Set(),
  error: null,
  loaded: false,
}))

export async function loadServices(session: ServerSession): Promise<void> {
  const state = servicesOf(session)
  try {
    state.list = markRaw(await api.invoke('svc:list', await connectionId(session.connection)))
    state.error = null
  } catch (error) {
    state.error = errorText(error)
  }
  state.loaded = true
}

export function setServiceFilter(session: ServerSession, filter: Partial<Pick<ServicesState, 'filter' | 'query'>>) {
  Object.assign(servicesOf(session), filter)
}

const rank = (unit: ServiceUnit): number => {
  if (unit.active === 'failed') return 0
  return unit.active === 'active' ? 1 : 2
}

/** the units shown: the filter and the search, the failed ones first */
export function shownServices(state: ServicesState): ServiceUnit[] {
  const query = state.query.toLowerCase()
  const matches = (unit: ServiceUnit) =>
    !query || unit.unit.toLowerCase().includes(query) || (unit.desc ?? '').toLowerCase().includes(query)
  return state.list
    .filter(unit => SERVICE_FILTERS[state.filter](unit) && matches(unit))
    .sort((a, b) => rank(a) - rank(b) || a.unit.localeCompare(b.unit))
}

export async function runServiceAction(session: ServerSession, unit: string, action: ServiceAction): Promise<void> {
  const confirmed =
    action === 'start' ||
    (await confirmChoice(t('svc.' + action), t('svc.confirm.' + action, { unit }), t('svc.' + action), t('btn.cancel')))
  if (!confirmed) return
  const state = servicesOf(session)
  state.busy.add(unit)
  try {
    await api.invoke('svc:action', await connectionId(session.connection), unit, action)
    toast(t('svc.ok.' + action, { unit }))
  } catch (error) {
    toast(t('svc.err', { action: t('svc.' + action), unit, error: errorText(error) }), true)
  }
  state.busy.delete(unit)
  await loadServices(session)
}

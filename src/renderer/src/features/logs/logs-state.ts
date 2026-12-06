// The logs panel of each server tab: the source followed (the journal, a unit, a known file or any file) and its
// stream. The stream runs while the panel is open; the favorites (a filter on a source) are shared by every server.
import type { LogFavorite, LogSpec } from '@shared/ops/types'
import { ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import type { ServerSession } from '../server-tab/server-session'
import { openPanel } from '../server-views/panel-state'
import { perSession } from '../server-views/session-state'
import type { LevelFilter } from './log-lines'
import { createLogView, setLogFilter, startLog, stopLog, type LogView } from './log-view'

interface LogSource {
  kind: 'journal' | 'file'
  path?: string
  /** what the user types for it */
  needs?: 'unit' | 'path'
}

export const LOG_SOURCES: Record<string, LogSource> = {
  journal: { kind: 'journal' },
  unit: { kind: 'journal', needs: 'unit' },
  nginx_error: { kind: 'file', path: '/var/log/nginx/error.log' },
  nginx_access: { kind: 'file', path: '/var/log/nginx/access.log' },
  syslog: { kind: 'file', path: '/var/log/syslog' },
  auth: { kind: 'file', path: '/var/log/auth.log' },
  file: { kind: 'file', needs: 'path' },
}

export interface LogsState {
  source: string
  unit: string
  path: string
  view: LogView
  /** stopped by its button: opening the panel again does not start it */
  userStopped: boolean
}

export const logsOf = perSession<LogsState>(session => ({
  source: 'journal',
  unit: '',
  path: '',
  view: createLogView(session.connection),
  userStopped: false,
}))

/** the stream of the source chosen, null while the unit or the path is missing */
export function specOf(state: Pick<LogsState, 'source' | 'unit' | 'path'>): LogSpec | null {
  const source = LOG_SOURCES[state.source] ?? { kind: 'journal' }
  if (source.needs === 'unit') return state.unit.trim() ? { kind: 'journal', unit: state.unit.trim() } : null
  if (source.needs === 'path')
    return state.path.trim().startsWith('/') ? { kind: 'file', path: state.path.trim() } : null
  return source.path ? { kind: 'file', path: source.path } : { kind: 'journal' }
}

export function startLogs(session: ServerSession): void {
  const state = logsOf(session)
  const spec = specOf(state)
  state.userStopped = false
  if (spec) void startLog(state.view, spec)
}

export function stopLogs(session: ServerSession, byUser: boolean): void {
  const state = logsOf(session)
  state.userStopped = byUser
  stopLog(state.view)
}

export function setSource(session: ServerSession, changes: Partial<Pick<LogsState, 'source' | 'unit' | 'path'>>): void {
  Object.assign(logsOf(session), changes)
}

/** the logs button of a service: the panel on that unit */
export function openUnitLogs(session: ServerSession, unit: string): void {
  setSource(session, { source: 'unit', unit })
  openPanel(session, 'logs')
  startLogs(session)
}

// ---------- favorites

export const favorites = ref<LogFavorite[]>([])
let loaded = false

export async function loadFavorites(): Promise<void> {
  if (loaded) return
  loaded = true
  favorites.value = await api.invoke('favs:list')
}

export async function saveFavorite(session: ServerSession): Promise<void> {
  const state = logsOf(session)
  const fields = [{ name: 'name', label: t('log.fav_name'), value: state.view.text || t('log.src.' + state.source) }]
  const values = await formDialog(t('log.fav_save'), fields, t('btn.save'))
  const name = String(values?.name ?? '').trim()
  if (!name) return
  const source = { key: state.source, unit: state.unit, path: state.path }
  try {
    favorites.value = await api.invoke('favs:save', { name, text: state.view.text, level: state.view.level, source })
  } catch (error) {
    toast(errorText(error), true)
  }
}

export async function deleteFavorite(favorite: LogFavorite): Promise<void> {
  favorites.value = await api.invoke('favs:delete', favorite.id)
}

export function applyFavorite(session: ServerSession, favorite: LogFavorite): void {
  const source = favorite.source ?? { key: 'journal' }
  setSource(session, { source: source.key, unit: source.unit ?? '', path: source.path ?? '' })
  setLogFilter(logsOf(session).view, { text: favorite.text, level: favorite.level as LevelFilter })
  startLogs(session)
}

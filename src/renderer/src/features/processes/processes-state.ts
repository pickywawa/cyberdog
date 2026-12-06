// The processes of each server tab: a snapshot every 5 seconds while shown (CPU and alerts come from the previous
// one and from 5 minutes of history), the process selected with its details and logs, and the signals sent.
import { markRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as processTools from '@shared/processes/processes'
import type { ObservedProcess, ObservedSnapshot, ProcessSample } from '@shared/processes/processes'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { sizeOf } from '../explorer/file-format'
import { loadPane } from '../explorer/pane'
import { createLogView, startLog, stopLog, type LogView } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import {
  parseDetails,
  type ProcessDetails,
  type ProcessFilter,
  type ProcessMode,
  type ProcessSort,
} from './process-list'

export interface ProcessesState {
  snapshot: ObservedSnapshot | null
  /** samples of the last 5 minutes by process identity */
  history: Map<string, ProcessSample[]>
  query: string
  mode: ProcessMode
  filter: ProcessFilter
  sort: ProcessSort
  /** the groups opened */
  expanded: Set<string>
  /** the identity of the process selected */
  selected: string | null
  details: ProcessDetails | null
  detailError: string | null
  /** the details asked last (an older answer is dropped) */
  request: number
  busy: boolean
  signaling: boolean
  error: string | null
  explain: boolean
  log: LogView | null
}

export const processesOf = perSession<ProcessesState>(() => ({
  snapshot: null,
  history: markRaw(new Map()),
  query: '',
  mode: 'name',
  filter: 'all',
  sort: 'interesting',
  expanded: new Set(),
  selected: null,
  details: null,
  detailError: null,
  request: 0,
  busy: false,
  signaling: false,
  error: null,
  explain: false,
  log: null,
}))

export type ListSettings = Partial<Pick<ProcessesState, 'query' | 'mode' | 'filter' | 'sort' | 'explain'>>

export function setListSettings(session: ServerSession, settings: ListSettings): void {
  Object.assign(processesOf(session), settings)
}

export function toggleGroup(session: ServerSession, key: string, open: boolean): void {
  const expanded = processesOf(session).expanded
  if (open) expanded.add(key)
  else expanded.delete(key)
}

const connId = (session: ServerSession): Promise<string> => connectionId(session.connection)

function stopProcessLog(state: ProcessesState): void {
  if (state.log) stopLog(state.log)
  state.log = null
}

/** a reboot invalidates every baseline, even a reused pid and start time */
function forgetHistory(state: ProcessesState): void {
  state.history.clear()
  state.selected = null
  state.details = null
  state.request++
  stopProcessLog(state)
}

export async function pollProcesses(session: ServerSession): Promise<void> {
  const state = processesOf(session)
  if (state.busy) return
  state.busy = true
  try {
    const snapshot = await api.invoke('process:list', await connId(session))
    if (state.snapshot && snapshot.uptime < state.snapshot.uptime) forgetHistory(state)
    state.snapshot = markRaw(processTools.observe(snapshot, state.snapshot, state.history))
    state.error = null
  } catch (error) {
    state.error = errorText(error)
  } finally {
    state.busy = false
  }
}

export const selectedProcess = (state: ProcessesState): ObservedProcess | undefined =>
  state.snapshot?.list.find(process => processTools.identity(process) === state.selected)

export async function selectProcess(session: ServerSession, process: ObservedProcess): Promise<void> {
  const state = processesOf(session)
  const request = ++state.request
  stopProcessLog(state)
  Object.assign(state, { selected: processTools.identity(process), details: null, detailError: null, explain: false })
  try {
    const raw = await api.invoke('process:details', await connId(session), { pid: process.pid, start: process.start })
    if (request === state.request) state.details = parseDetails(raw)
  } catch (error) {
    if (request === state.request) state.detailError = errorText(error)
  }
}

export function closeProcess(session: ServerSession): void {
  const state = processesOf(session)
  state.request++
  state.selected = null
  stopProcessLog(state)
}

/** leaving the panel: the logs stop and a pending answer is dropped */
export function leaveProcesses(session: ServerSession): void {
  const state = processesOf(session)
  stopProcessLog(state)
  state.request++
}

export async function signalProcess(session: ServerSession, process: ObservedProcess, signal: 'TERM' | 'KILL') {
  const state = processesOf(session)
  const name = 'SIG' + signal
  const message = t('proc.confirm', { name: process.name, pid: process.pid, signal: name })
  if (state.signaling || !(await confirmChoice(t('proc.' + signal.toLowerCase()), message, name, t('btn.cancel'))))
    return
  state.signaling = true
  try {
    await api.invoke('process:signal', await connId(session), { pid: process.pid, start: process.start }, signal)
    toast(t('proc.sent', { signal: name, pid: process.pid }))
  } catch (error) {
    toast(errorText(error), true)
  } finally {
    state.signaling = false
  }
  await pollProcesses(session)
}

/** selects the process when it is not, and tells whether it still is once its details are there */
async function withDetails(session: ServerSession, process: ObservedProcess): Promise<boolean> {
  const state = processesOf(session)
  const identity = processTools.identity(process)
  if (state.selected !== identity || !state.details) await selectProcess(session, process)
  return state.selected === identity
}

/** its working folder in the active pane */
export async function openProcessFolder(session: ServerSession, process: ObservedProcess): Promise<void> {
  if (!(await withDetails(session, process))) return
  const cwd = processesOf(session).details?.cwd
  if (cwd?.startsWith('/')) void loadPane(session.active, cwd)
  else toast(t('proc.restricted'), true)
}

/** the journal of its service, or of its pid */
export async function showProcessLogs(session: ServerSession, process: ObservedProcess): Promise<void> {
  if (!(await withDetails(session, process))) return
  const state = processesOf(session)
  stopProcessLog(state)
  const log = createLogView(session.connection)
  state.log = log
  void startLog(log, { kind: 'journal', ...(process.service ? { unit: process.service } : { pid: process.pid }) })
}

export const alertText = (alert: ObservedProcess['alerts'][number]): string =>
  t('proc.' + alert.key, { ...alert, size: alert.size == null ? '' : sizeOf(alert.size) })

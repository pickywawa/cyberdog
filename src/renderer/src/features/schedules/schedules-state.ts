// The scheduled tasks of each server tab: a snapshot every 30 seconds while shown, the task selected (its last run
// now, its logs), and the edits of the connected user's crontab (a line changed meanwhile is refused).
import type { CronDraft, CronEntry, ScheduleEdit, ScheduleSnapshot, SystemdTimer } from '@shared/ops/types'
import { markRaw } from 'vue'
import { language, t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { createLogView, startLog, stopLog, type LogView } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import { scheduleItems, serverWall, type ScheduleFilter, type ScheduleItem } from './schedule-items'

export interface ScheduleRun {
  id: string
  running: boolean
  code?: number
  out?: string
  error?: string
}

export interface ScheduleDraft extends CronDraft {
  /** the line edited; none for a new one */
  entry: CronEntry | null
}

export interface SchedulesState {
  snapshot: ScheduleSnapshot | null
  /** when the snapshot was taken (ms of this computer) */
  at: number
  error: string | null
  busy: boolean
  query: string
  filter: ScheduleFilter
  selected: string | null
  editing: ScheduleDraft | null
  saving: boolean
  run: ScheduleRun | null
  log: LogView | null
}

export const schedulesOf = perSession<SchedulesState>(() => ({
  snapshot: null,
  at: 0,
  error: null,
  busy: false,
  query: '',
  filter: 'all',
  selected: null,
  editing: null,
  saving: false,
  run: null,
  log: null,
}))

const connId = (session: ServerSession): Promise<string> => connectionId(session.connection)
const ct = (key: string, vars?: Record<string, unknown>): string => t('cron.' + key, vars)

export const wallNow = (state: SchedulesState): number => (state.snapshot ? serverWall(state.snapshot, state.at) : 0)

export function itemsOf(state: SchedulesState): ScheduleItem[] {
  return state.snapshot ? scheduleItems(state.snapshot, wallNow(state), t, language()) : []
}

export async function pollSchedules(session: ServerSession): Promise<void> {
  const state = schedulesOf(session)
  if (state.busy) return
  state.busy = true
  try {
    state.snapshot = markRaw(await api.invoke('sched:list', await connId(session)))
    state.at = Date.now()
    state.error = null
  } catch (error) {
    state.error = errorText(error)
  } finally {
    state.busy = false
  }
}

export function setScheduleFilter(session: ServerSession, filter: Partial<Pick<SchedulesState, 'query' | 'filter'>>) {
  Object.assign(schedulesOf(session), filter)
}

function stopScheduleLog(state: SchedulesState): void {
  if (state.log) stopLog(state.log)
  state.log = null
}

export function selectSchedule(session: ServerSession, item: ScheduleItem): void {
  const state = schedulesOf(session)
  if (state.selected !== item.id) {
    stopScheduleLog(state)
    state.run = null
  }
  state.selected = item.id
  state.editing = null
}

export function closeSchedule(session: ServerSession): void {
  const state = schedulesOf(session)
  state.selected = null
  state.run = null
  stopScheduleLog(state)
}

export function leaveSchedules(session: ServerSession): void {
  const state = schedulesOf(session)
  stopScheduleLog(state)
  state.editing = null
}

export function showScheduleLogs(session: ServerSession, unit: string): void {
  const state = schedulesOf(session)
  stopScheduleLog(state)
  const log = createLogView(session.connection)
  state.log = log
  void startLog(log, { kind: 'journal', unit })
}

export async function timerAction(session: ServerSession, timer: SystemdTimer, action: 'start' | 'enable' | 'disable') {
  const unit = action === 'start' ? timer.unit : timer.name
  try {
    await api.invoke('sched:timer', await connId(session), unit, action)
    toast(ct('ok_' + action, { unit }))
    if (action === 'start') showScheduleLogs(session, timer.unit)
  } catch (error) {
    toast(errorText(error), true)
  }
  await pollSchedules(session)
}

/** runs a task now (a timer starts its service); the output of a cron line is shown under it */
export async function runSchedule(session: ServerSession, item: ScheduleItem): Promise<void> {
  const ok = ct('run')
  if (!(await confirmChoice(ok, ct('run_confirm', { name: item.title }), ok, t('btn.cancel')))) return
  const state = schedulesOf(session)
  state.selected = item.id
  state.editing = null
  if (item.kind === 'timer') return timerAction(session, item.origin as SystemdTimer, 'start')
  const origin = item.origin as CronEntry
  state.run = { id: item.id, running: true }
  const run = state.run
  try {
    Object.assign(
      run,
      await api.invoke('sched:run', await connId(session), { id: item.id, source: origin.source, raw: origin.raw }),
    )
  } catch (error) {
    Object.assign(run, { error: errorText(error), code: -1 })
  }
  run.running = false
  if (state.run?.id === item.id)
    toast(
      run.code === 0 ? ct('done', { name: item.title }) : run.error || ct('exit', { code: run.code }),
      run.code !== 0,
    )
}

const crontabError = (error: unknown): string => {
  const message = errorText(error)
  return /crontab changed/.test(message) ? ct('changed') : message
}

async function editCrontab(session: ServerSession, edit: ScheduleEdit): Promise<boolean> {
  try {
    await api.invoke('sched:edit', await connId(session), edit)
    toast(ct('saved'))
    return true
  } catch (error) {
    toast(crontabError(error), true)
    return false
  } finally {
    await pollSchedules(session)
  }
}

export function toggleSchedule(session: ServerSession, entry: CronEntry): Promise<boolean> {
  return editCrontab(session, { type: 'toggle', line: entry.line, raw: entry.raw })
}

export async function deleteSchedule(session: ServerSession, item: ScheduleItem): Promise<void> {
  const entry = item.origin as CronEntry
  const label = ct('delete')
  if (!(await confirmChoice(label, ct('delete_confirm', { name: item.title }), label, t('btn.cancel')))) return
  if (await editCrontab(session, { type: 'delete', line: entry.line, raw: entry.raw }))
    schedulesOf(session).selected = null
}

export function startEditing(session: ServerSession, entry: CronEntry | null): void {
  const state = schedulesOf(session)
  if (!state.snapshot) return
  if (!state.snapshot.cron.available) return toast(ct('no_crontab'), true)
  stopScheduleLog(state)
  state.run = null
  state.editing = {
    entry,
    name: entry?.name ?? '',
    schedule: entry?.schedule ?? '0 3 * * *',
    command: entry?.command ?? '',
  }
  state.selected = entry?.id ?? null
}

export function updateDraft(session: ServerSession, changes: Partial<CronDraft>): void {
  const draft = schedulesOf(session).editing
  if (draft) Object.assign(draft, changes)
}

export function cancelEditing(session: ServerSession): void {
  schedulesOf(session).editing = null
}

export async function saveDraft(session: ServerSession): Promise<void> {
  const state = schedulesOf(session)
  const draft = state.editing
  if (!draft || state.saving) return
  if (!draft.command.trim()) return toast(ct('command_required'), true)
  const entry = { name: draft.name, schedule: draft.schedule.trim(), command: draft.command.trim() }
  const target = draft.entry
  state.saving = true
  const edit: ScheduleEdit = target
    ? { type: 'update', entry, line: target.line, raw: target.raw }
    : { type: 'add', entry }
  const ok = await editCrontab(session, edit)
  state.saving = false
  if (!ok) return
  state.editing = null
  // the line just written (the last one with that schedule and command)
  const written = state.snapshot?.entries.filter(
    line => line.source === 'user' && line.command === entry.command && line.schedule === entry.schedule,
  )
  state.selected = written?.at(-1)?.id ?? null
}

// A live log stream shown in a panel (system logs, the logs of a container or of a pod): its lines (the last 3000),
// the filter, the counters of errors and warnings, and whether it is live or ended.
import type { LogLine, LogSpec } from '@shared/ops/types'
import { markRaw, reactive, toRaw } from 'vue'
import { api } from '../../services/api'
import { logTools } from '../../services/shared-modules'
import { errorText } from '../../ui/errors'
import { connectionId, type FileConnection } from '../explorer/connection'
import { needsPermission, toShownLine, type LevelFilter, type ShownLine } from './log-lines'

const MAX_LINES = 3000

export interface LogView {
  connection: FileConnection
  lines: ShownLine[]
  text: string
  level: LevelFilter
  /** the list follows the new lines (until scrolled up) */
  follow: boolean
  id: string | null
  spec: LogSpec | null
  state: 'idle' | 'live' | 'ended'
  code: number | null
  /** the logs need more rights: offer sudo */
  permission: boolean
  errors: number
  warnings: number
}

const streams = new Map<string, LogView>()

export function createLogView(connection: FileConnection): LogView {
  return reactive({
    connection: markRaw(connection),
    lines: markRaw([]),
    text: '',
    level: 'all',
    follow: true,
    id: null,
    spec: null,
    state: 'idle',
    code: null,
    permission: false,
    errors: 0,
    warnings: 0,
  }) as LogView
}

export function addLines(view: LogView, lines: LogLine[]): void {
  const shown = lines.map(line => toShownLine(line, logTools.levelOf))
  for (const line of shown) {
    if (line.lv === 'error') view.errors++
    else if (line.lv === 'warn') view.warnings++
  }
  if (view.lines.length < 20 && lines.some(needsPermission)) view.permission = true
  view.lines = markRaw([...view.lines, ...shown].slice(-MAX_LINES))
}

export function setLogFilter(view: LogView, filter: { text?: string; level?: LevelFilter }): void {
  Object.assign(view, filter)
}

export function setFollow(view: LogView, follow: boolean): void {
  view.follow = follow
}

export function clearLines(view: LogView): void {
  view.lines = markRaw([])
  view.errors = 0
  view.warnings = 0
}

export function stopLog(view: LogView): void {
  if (view.id) {
    streams.delete(view.id)
    void api.invoke('log:stop', view.id)
  }
  view.id = null
  if (view.state === 'live') view.state = 'idle'
}

export async function startLog(view: LogView, spec: LogSpec): Promise<void> {
  stopLog(view)
  clearLines(view)
  Object.assign(view, { permission: false, spec, state: 'live', code: null })
  try {
    const id = await api.invoke('log:start', await connectionId(view.connection), spec)
    // stopped while starting
    if (view.state !== 'live' || toRaw(view.spec) !== spec) return void api.invoke('log:stop', id)
    view.id = id
    streams.set(id, view)
  } catch (error) {
    view.state = 'ended'
    addLines(view, [{ m: errorText(error), err: true }])
  }
}

/** the same stream again, with sudo */
export function restartWithSudo(view: LogView): void {
  if (view.spec) void startLog(view, { ...view.spec, sudo: true })
}

function endLog(view: LogView, code: number | null): void {
  if (view.id) streams.delete(view.id)
  Object.assign(view, { id: null, state: 'ended', code })
}

export function listenToLogs(): void {
  api.on('log:data', (id, lines) => {
    const view = streams.get(id)
    if (view) addLines(view, lines)
  })
  api.on('log:end', (id, code) => {
    const view = streams.get(id)
    if (view) endLog(view, code)
  })
}

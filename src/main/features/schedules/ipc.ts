// Scheduled tasks: crontabs, periodic scripts and systemd timers.
import type { ScheduleSnapshot, TaskRef } from '@shared/ops/types'
import scheduleModel from '../../../shared/schedules/schedules'
import type { AppContext } from '../../core/app-context'
import type { Connection, SshClient } from '../../core/connections'
import { handle } from '../../core/ipc'
import { sudoOf } from '../../core/privilege'
import { asRoot, exec, lastLines } from '../../core/shell'

type Shell = Connection & { client: SshClient }
interface Command {
  command: string
  input?: string
}

const UNIT_NAME = /^[\w@:.\\-]+$/
const TIMER_ACTIONS = ['start', 'enable', 'disable']
const q = (value: string): string => scheduleModel.q(value)

async function snapshotOf(connection: Shell): Promise<ScheduleSnapshot> {
  const result = await exec(connection.client, 'sh -s', { input: scheduleModel.SNAPSHOT, timeout: 30000, max: 4e6 })
  if (result.code !== 0) throw new Error(result.out.trim() || 'Schedule snapshot failed')
  return scheduleModel.parse(result.out) as ScheduleSnapshot
}

/** The command of a task, from a fresh snapshot (never from the window); another user's task runs as that user. */
function runCommand(ctx: AppContext, connection: Shell, snapshot: ScheduleSnapshot, ref: TaskRef): Command {
  const snap = snapshot as unknown as {
    me: string
    periodic: Array<{ id: string; file: string }>
    entries: Array<{ id: string; raw: string; user?: string; command: string }>
  }
  if (ref?.source === 'periodic') {
    const task = snap.periodic.find(p => p.id === ref.id)
    if (!task) throw new Error(ctx.t('cron.changed'))
    const sudo = sudoOf(connection)
    const file = q(task.file)
    return {
      command: `if [ "$(id -u)" = 0 ]; then exec ${file}; else exec ${sudo.prefix} ${file}; fi`,
      input: sudo.input,
    }
  }
  const entry = snap.entries.find(e => e.id === ref?.id && e.raw === ref.raw)
  if (!entry) throw new Error(ctx.t('cron.changed'))
  const script = scheduleModel.runScript(entry)
  const input = scheduleModel.cronCommand(entry.command).stdin as string | undefined
  if (!entry.user || entry.user === snap.me) return { command: `sh -c ${q(script)}`, input }
  const sudo = sudoOf(connection)
  const user = q(entry.user)
  return {
    command: `if [ "$(id -u)" = 0 ]; then exec su -s /bin/sh ${user} -c ${q(script)}; else exec ${sudo.prefix} -u ${user} sh -c ${q(script)}; fi`,
    input: (sudo.input || '') + (input || '') || undefined,
  }
}

export function registerSchedules(ctx: AppContext): void {
  const shell = (connId: string) => ctx.connections.shell(connId)
  handle('sched:list', connId => snapshotOf(shell(connId)))
  // edits only the connected user's crontab; the line must still be what the window saw
  handle('sched:edit', async (connId, edit) => {
    const { client } = shell(connId)
    const current = await exec(client, 'crontab -l 2>/dev/null')
    const next = scheduleModel.applyEdit(current.code === 0 ? current.out : '', edit || {})
    const result = await exec(client, 'crontab -', { input: next, timeout: 30000 })
    if (result.code !== 0) throw new Error(result.out.trim() || `exit ${result.code}`)
  })
  handle('sched:run', async (connId, ref) => {
    const connection = shell(connId)
    const { command, input } = runCommand(ctx, connection, await snapshotOf(connection), ref)
    const result = await exec(connection.client, command, { input, timeout: 600000 })
    return { code: result.code, out: result.out }
  })
  handle('sched:timer', async (connId, unit, action) => {
    const kind = action === 'start' ? '.service' : '.timer'
    if (!TIMER_ACTIONS.includes(action) || typeof unit !== 'string' || !UNIT_NAME.test(unit) || !unit.endsWith(kind))
      throw new Error('invalid')
    const connection = shell(connId)
    const sudo = sudoOf(connection)
    const sub = action === 'start' ? `start --no-block ${q(unit)}` : `${action} --now ${q(unit)}`
    const result = await exec(connection.client, asRoot(`systemctl ${sub}`, sudo), {
      input: sudo.input,
      timeout: 60000,
    })
    if (result.code !== 0) throw new Error(lastLines(result.out) || `exit ${result.code}`)
  })
}

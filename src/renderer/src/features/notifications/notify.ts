// "It is done": a system notification when a long task ends (transfers, a quick action, a synchronization, a command
// of the terminal). Only for tasks of LONG_TASK or more, when Settings › General allows it; the main process shows it
// only while the window is in the background.
import { api } from '../../services/api'
import { useSettings } from '../settings/settings-store'

/** a task shorter than this is not worth a notification */
export const LONG_TASK = 10_000

/** a task that started at `started` (ms) ended */
export function notifyDone(title: string, body: string, started: number, now = Date.now()): void {
  if (now - started < LONG_TASK || useSettings().settings.notifyLongTasks === false) return
  api.send('app:notify', title, body)
}

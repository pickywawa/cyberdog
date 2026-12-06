// Process explorer (Linux over SSH, no agent): a snapshot of /proc, details of a process, signals.
import * as processModel from '../../../shared/processes/processes'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { exec } from '../../core/shell'

const MAX_SNAPSHOT = 8e6

export function registerProcesses(ctx: AppContext): void {
  const client = (connId: string) => ctx.connections.shell(connId).client
  handle('process:list', async connId => {
    const result = await exec(client(connId), 'sh -s', { input: processModel.SNAPSHOT, max: MAX_SNAPSHOT })
    if (result.code !== 0) throw new Error(result.out || 'Process snapshot failed')
    if (result.out.length >= MAX_SNAPSHOT) throw new Error('Process snapshot exceeds size limit')
    return processModel.parse(result.out)
  })
  handle('process:details', async (connId, process) => {
    const result = await exec(client(connId), 'sh -s', { input: processModel.details(process) })
    if (result.code !== 0) throw new Error(result.out || 'Process unavailable')
    return result.out
  })
  handle('process:signal', async (connId, process, signal) => {
    const result = await exec(client(connId), 'sh -s', { input: processModel.signal(process, signal) })
    if (result.code !== 0) throw new Error(result.out || 'Signal failed')
  })
}

// Terminals: an SSH shell on a server, or a shell of this computer (local-terminal.js, node-pty).
import { ipcMain } from 'electron'
import type { AppContext } from '../../core/app-context'
import type { ShellStream, SshClient } from '../../core/connections'
import { handle, listen } from '../../core/ipc'
import { call, cdCommand } from '../../core/shell'
import localTerminal from './local-terminal'

interface ShellRequest {
  id: string
  serverId: string
  cols: number
  rows: number
  cwd?: string
}

async function openShell(ctx: AppContext, { id, serverId, cols, rows, cwd }: ShellRequest) {
  const { connections, extension, window } = ctx
  const ticket = extension.beginConnection?.(serverId)
  let client: SshClient | undefined
  try {
    const server = await ctx.servers.resolve(serverId)
    client = await ctx.ssh.connect(server, { ticket })
    const stream = await call<ShellStream>(client, 'shell', { term: 'xterm-256color', cols, rows })
    const opened = client
    connections.add(id, { client: opened, stream, server })
    stream.on('data', data => window.send('term:data', id, String(data)))
    stream.on('close', () => opened.end())
    opened.on('close', () => connections.drop(id))
    if (cwd) stream.write(`${cdCommand(cwd)}\n`)
  } catch (error) {
    client?.end()
    throw error
  } finally {
    extension.endConnection?.(ticket)
  }
}

export function registerTerminals(ctx: AppContext): void {
  const { connections } = ctx
  // eslint-disable-next-line max-params -- the signature of the IPC contract
  handle('term:open', (id, serverId, cols, rows, cwd) => openShell(ctx, { id, serverId, cols, rows, cwd }))
  listen('term:write', (_event, id, data) => {
    const connection = connections.get(id)
    if (connection?.pty) connection.pty.write(data)
    else connection?.stream?.write(data)
  })
  listen('term:resize', (_event, id, cols, rows) => {
    const connection = connections.get(id)
    if (!connection || !(cols > 0 && rows > 0)) return
    if (!connection.pty) return connection.stream?.setWindow(rows, cols, 0, 0)
    try {
      connection.pty.resize(cols, rows)
    } catch {
      // the shell already ended
    }
  })
  localTerminal.register({
    ipcMain,
    conns: connections,
    send: ctx.window.sendUntyped,
    drop: (id: string) => connections.drop(id),
    isWin: ctx.platform.isWin,
  })
}

// "Edit with…": the file is downloaded to a temporary folder, opened in the chosen application, and sent back to the
// server each time it is saved. Files of the local pane are opened in place.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path, { posix } from 'node:path'
import { shell } from 'electron'
import type { AppContext } from '../../core/app-context'
import type { Connection } from '../../core/connections'
import { handle } from '../../core/ipc'
import { call } from '../../core/shell'
import { localJoin } from '../transfers/transfer-sides'

const WATCH_INTERVAL = 700

function openWith(file: string, appPath: string | undefined, isMac: boolean): void {
  if (!appPath) void shell.openPath(file)
  else if (isMac) execFile('open', ['-a', appPath, file], () => {})
  else execFile(appPath, [file], () => {})
}

interface EditedCopy {
  connId: string
  connection: Connection
  local: string
  remote: string
}

/** Sends the file back to the server each time the application saves it. */
function watchCopy(ctx: AppContext, { connId, connection, local, remote }: EditedCopy): void {
  const { t, window } = ctx
  const name = posix.basename(remote)
  fs.watchFile(local, { interval: WATCH_INTERVAL }, async (current, previous) => {
    if (current.mtimeMs === previous.mtimeMs || !connection.sftp) return
    try {
      await call(connection.sftp, 'fastPut', local, remote)
      window.send('toast', t('t.file_sent', { name }))
      window.send('sftp:changed', connId, posix.dirname(remote), name)
    } catch (error) {
      window.send('toast', t('t.send_failed', { name, error: (error as Error).message }), true)
    }
  })
}

export function registerExternalEdit(ctx: AppContext): void {
  const { isMac } = ctx.platform
  handle('sftp:edit', async (connId, remote, appPath) => {
    const connection = ctx.connections.get(connId)
    if (!connection) throw new Error(ctx.t('err.lost'))
    if (connection.local) return openWith(connection.local.nativePath(remote), appPath, isMac)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-'))
    const local = localJoin(dir, posix.basename(remote))
    connection.tmp.push(dir)
    await call(ctx.connections.files(connId), 'fastGet', remote, local)
    watchCopy(ctx, { connId, connection, local, remote })
    openWith(local, appPath, isMac)
  })
}

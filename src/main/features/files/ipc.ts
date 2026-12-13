// The file explorer: connections to servers and to this computer, and what is done with their files.
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { registerBrowsing } from './browse'
import { registerDragOut, type DragCache } from './drag-out'
import { registerExternalEdit } from './external-edit'
import { FileConnections } from './file-connections'
import { removePaths } from './remove'
import { registerSelectionInfo } from './selection-info'
import { registerServerCommands } from './server-commands'
import { registerSystemOpen } from './system-open'

export interface FilesFeature {
  connections: FileConnections
  dragCache: DragCache
}

export function registerFiles(ctx: AppContext, onServerOpened: (serverId: string) => void): FilesFeature {
  const fileConnections = new FileConnections(ctx)
  // opening a server starts watching its synchronized folders
  handle('files:open', async serverId => {
    const opened = await fileConnections.open(serverId)
    onServerOpened(serverId)
    return opened
  })
  handle('files:openLocal', () => fileConnections.openLocal())
  registerSystemOpen(ctx)
  handle('conn:close', connId => {
    const connection = ctx.connections.get(connId)
    if (!connection) return
    // an SSH connection is forgotten once its client closes
    if (connection.client) return connection.client.end()
    try {
      connection.pty?.kill()
    } catch {
      // already ended
    }
    connection.sftp?.end?.()
    ctx.connections.drop(connId)
  })
  // the local pane sends files to the Trash / Recycle Bin instead of deleting them for good
  handle('sftp:rm', (connId, paths) => removePaths(ctx, connId, paths))
  registerBrowsing(ctx)
  registerSelectionInfo(ctx)
  registerServerCommands(ctx)
  registerExternalEdit(ctx)
  return { connections: fileConnections, dragCache: registerDragOut(ctx) }
}

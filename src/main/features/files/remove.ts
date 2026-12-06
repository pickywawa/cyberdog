// Deleting files: for good on a server, to the Trash / Recycle Bin in the local pane.
import { posix } from 'node:path'
import { shell } from 'electron'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import { call } from '../../core/shell'
import { lstat, readdir } from './sftp'

async function removeTree(files: FileAccess, path: string): Promise<void> {
  if (!(await lstat(files, path)).isDirectory()) return call(files, 'unlink', path)
  for (const entry of await readdir(files, path)) await removeTree(files, posix.join(path, entry.filename))
  await call(files, 'rmdir', path)
}

export async function removePaths(ctx: AppContext, connId: string, paths: string[]): Promise<void> {
  const local = ctx.connections.get(connId)?.local
  for (const path of paths) {
    if (local) await shell.trashItem(local.nativePath(path))
    else await removeTree(ctx.connections.files(connId), path)
  }
}

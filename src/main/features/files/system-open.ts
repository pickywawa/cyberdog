// "Open in Finder / File Explorer / Files": the server is handed to this computer's file manager, which mounts it with
// its own client (see @shared/files/system-open). The Mac App Store edition ships build/mas/stubs/system-open.ts.
import { execFile } from 'node:child_process'
import path from 'node:path'
import { shell } from 'electron'
import { fail } from '@shared/errors'
import { mountScript, systemOpen, type SystemOpen } from '@shared/files/system-open'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'

/** the AppleScript error of a dialog the user cancelled */
const CANCELLED = /-128|User canceled/i

function osascript(script: string): Promise<string> {
  return new Promise((resolve, reject) =>
    // the script goes through stdin: nothing of it shows in the process list
    execFile('osascript', ['-'], { timeout: 5 * 60000 }, (error, out, err) =>
      error ? reject(new Error((err || error.message).trim())) : resolve(out.trim()),
    ).stdin?.end(script),
  )
}

/** the folder inside a mounted volume, without leaving it */
export function insideVolume(volume: string, p: string): string {
  const inner = path.posix.normalize('/' + p).replace(/^\/+/, '')
  return path.join(volume, ...inner.split('/').filter(Boolean))
}

export async function openInSystem(target: SystemOpen): Promise<void> {
  if (target.kind === 'url') return shell.openExternal(target.url)
  if (target.kind === 'unc') {
    const error = await shell.openPath(target.path)
    if (error) fail(error)
    return
  }
  let volume: string
  try {
    volume = await osascript(mountScript(target.url, target.user))
  } catch (error) {
    if (CANCELLED.test((error as Error).message)) return
    throw error
  }
  const error = await shell.openPath(insideVolume(volume, target.path))
  if (error) fail(error)
}

export function registerSystemOpen(ctx: AppContext): void {
  handle('files:openInSystem', async (serverId, p) => {
    const target = systemOpen(await ctx.servers.resolve(serverId), process.platform, p || '/')
    if (!target) fail('sysopen.unavailable')
    await openInSystem(target as SystemOpen)
  })
}

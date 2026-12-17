// Dragging files to the Finder / Explorer: a native drag needs local files, so they are first downloaded into a
// temporary cache (capped in size), then the drag starts.
import fs from 'node:fs'
import os from 'node:os'
import path, { posix } from 'node:path'
import { nativeImage } from 'electron'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import { handle, listen } from '../../core/ipc'
import * as paths from '../../core/paths'
import { call } from '../../core/shell'
import { localJoin } from '../transfers/transfer-sides'
import { readdir, stat } from './sftp'

const MAX_BYTES = 300 * 1024 * 1024

export class DragCache {
  private root: string | undefined
  /** "connection:path:mtime:size" -> local copy */
  private readonly copies = new Map<string, string>()

  constructor(private readonly ctx: AppContext) {}

  async prepare(connId: string, remotePaths: string[]): Promise<string[]> {
    const files = this.ctx.connections.files(connId)
    const local = this.ctx.connections.get(connId)?.local
    if (local) return remotePaths.map(p => local.nativePath(p)) // already on this computer
    const out: string[] = []
    // each dragged item may weigh up to the cap
    for (const remote of remotePaths) out.push(await this.copyOf(files, connId, remote, { left: MAX_BYTES }))
    return out
  }

  /** Removes the cache at quit. */
  clear(): void {
    if (this.root) fs.rmSync(this.root, { recursive: true, force: true })
  }

  private async copyOf(files: FileAccess, connId: string, remote: string, budget: { left: number }): Promise<string> {
    const st = await stat(files, remote)
    const key = `${connId}:${remote}:${String(st.mtime)}:${st.size}`
    const cached = this.copies.get(key)
    if (cached && fs.existsSync(cached)) return cached
    this.root ??= fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-drag-'))
    const local = localJoin(fs.mkdtempSync(path.join(this.root, 'd-')), posix.basename(remote))
    await this.download(files, remote, local, { budget })
    this.copies.set(key, local)
    return local
  }

  /** links are followed, but a folder that leads back to one of its parents stops the copy */
  private async download(
    files: FileAccess,
    remote: string,
    local: string,
    walk: { budget: { left: number }; ancestors?: Set<string> },
  ): Promise<void> {
    const st = await stat(files, remote)
    if (!st.isDirectory()) {
      walk.budget.left -= st.size
      if (walk.budget.left < 0) throw new Error(this.ctx.t('err.drag_too_big', { size: '300 MB' }))
      return call(files, 'fastGet', remote, local)
    }
    const canonical = await call<string>(files, 'realpath', remote)
    if (walk.ancestors?.has(canonical)) throw new Error('Directory symlink cycle: ' + remote)
    const ancestors = new Set([...(walk.ancestors ?? []), canonical])
    fs.mkdirSync(local, { recursive: true })
    for (const entry of await readdir(files, remote)) {
      const next = { budget: walk.budget, ancestors }
      await this.download(files, posix.join(remote, entry.filename), localJoin(local, entry.filename), next)
    }
  }
}

export function registerDragOut(ctx: AppContext): DragCache {
  const cache = new DragCache(ctx)
  handle('drag:prepare', (connId, remotePaths) => cache.prepare(connId, remotePaths))
  listen('drag:start', (event, files) => {
    const icon = nativeImage.createFromPath(paths.resource('drag.png'))
    event.sender.startDrag({ file: files[0] ?? '', files, icon })
  })
  return cache
}

// Downloads, uploads and copies between servers, through the transfer queue.
import fs from 'node:fs'
import path, { posix } from 'node:path'
import type { OpenDialogOptions } from 'electron'
import type { TransferOptions } from '@shared/transfers/types'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import type { FileConnections } from '../files/file-connections'
import { stat } from '../files/sftp'
import { registerPaste } from './paste'
import { TransferQueue } from './queue'
import { localJoin } from './transfer-sides'

const MAX_FETCH = 20

type DialogProperty = NonNullable<OpenDialogOptions['properties']>[number]

/** Files, folders, or both (only macOS's dialog picks both at once). */
function pickable(kind: string | undefined, isMac: boolean): DialogProperty[] {
  if (kind === 'dir') return ['openDirectory']
  if (isMac && kind !== 'file') return ['openFile', 'openDirectory']
  return ['openFile']
}

function registerQueue(queue: TransferQueue): void {
  const { transfers } = queue
  handle('transfer:conflict-answer', (id, answer) => queue.answer(id, answer))
  handle('transfers:list', () => transfers.list())
  handle('transfers:cancel', id => transfers.cancel(id))
  handle('transfers:pause', id => transfers.pause(id))
  handle('transfers:resume', id => transfers.resume(id))
  handle('transfers:retry-failed', () => transfers.retryFailed())
  handle('transfers:start-all', () => {
    for (const job of transfers.list()) if (job.state === 'paused') transfers.resume(job.id).catch(() => {})
  })
  handle('transfers:priority', (id, priority) => transfers.setPriority(id, priority))
  handle('transfers:move', (id, delta) => transfers.move(id, Number(delta)))
  handle('transfers:clear', id => {
    transfers.clear(id || undefined)
    return transfers.list()
  })
}

class Transfer {
  constructor(
    private readonly ctx: AppContext,
    private readonly queue: TransferQueue,
  ) {}

  /** The server's download folder when it is set and exists, the user's Downloads otherwise. */
  downloadsDir(connId: string): string {
    const preferred = this.ctx.connections.get(connId)?.server?.downloadDir
    const usable = preferred && path.isAbsolute(preferred) && fs.existsSync(preferred)
    return usable && fs.statSync(preferred).isDirectory() ? preferred : this.ctx.app.getPath('downloads')
  }

  serverIdOf(connId: string): string {
    this.ctx.connections.files(connId)
    return this.ctx.connections.get(connId)?.server?.id ?? ''
  }

  /** One file: a save dialog (which already asked about replacing it); several: a folder to download into. */
  async download(connId: string, paths: string[], options: TransferOptions = {}): Promise<string | null> {
    const { t, window } = this.ctx
    const files = this.ctx.connections.files(connId)
    const downloads = this.downloadsDir(connId)
    const first = paths[0] ?? ''
    const single = paths.length === 1 && !(await stat(files, first)).isDirectory()
    let target: string | undefined
    if (single)
      target = (await window.showSaveDialog({ defaultPath: path.join(downloads, posix.basename(first)) })).filePath
    else {
      const r = await window.showOpenDialog({
        title: t('dlg.download_into'),
        defaultPath: downloads,
        properties: ['openDirectory', 'createDirectory'],
      })
      target = r.canceled ? undefined : r.filePaths[0]
    }
    if (!target) return null
    const folder = target
    const serverId = this.serverIdOf(connId)
    const ok = await this.queue.transfers.run(connId, 'download', posix.basename(first), {
      hold: !!options.hold,
      policy: single ? 'overwrite' : undefined,
      refs: { src: { connId, serverId }, dst: { disk: true } },
      serverIds: [serverId],
      top: paths.map(p => ({ source: p, target: single ? folder : localJoin(folder, posix.basename(p)) })),
    })
    return ok ? target : null
  }

  /** Files a quick action asks for ("cyberdog:download /path"): straight to the download folder. */
  async fetch(connId: string, paths: unknown): Promise<string[]> {
    const serverId = this.serverIdOf(connId)
    const list = (Array.isArray(paths) ? paths : [])
      .filter((p): p is string => typeof p === 'string' && p.startsWith('/') && !p.includes('\0'))
      .slice(0, MAX_FETCH)
    if (!list.length) return []
    const dir = this.downloadsDir(connId)
    const top = list.map(p => ({ source: p, target: localJoin(dir, posix.basename(p)) }))
    const running = this.queue.transfers.run(connId, 'download', posix.basename(list[0] ?? ''), {
      refs: { src: { connId, serverId }, dst: { disk: true } },
      serverIds: [serverId],
      top,
    })
    const jobId = this.queue.lastJobId()
    await running
    // where the files really are ("Keep both" renames them)
    const plan = (jobId && this.queue.job(jobId)?.plan) || []
    return top
      .map(x => plan.find(item => item.source === x.source && !item.skipped)?.target)
      .filter((file): file is string => !!file && fs.existsSync(file))
  }
}

export function registerTransfers(ctx: AppContext, fileConnections: FileConnections): TransferQueue {
  const queue = new TransferQueue(ctx, ref => fileConnections.resolve(ref))
  const transfer = new Transfer(ctx, queue)
  const { connections, t } = ctx
  registerQueue(queue)
  // opts.hold: add to the queue without starting (the queue's Start button starts it)
  handle('sftp:download', (connId, paths, options) => transfer.download(connId, paths, options))
  // files already at the target are handled one by one through the conflict question
  handle('sftp:upload', (connId, locals, dir, options = {}) => {
    const serverId = transfer.serverIdOf(connId)
    return queue.transfers.run(connId, 'upload', path.basename(locals[0] ?? ''), {
      hold: !!options.hold,
      refs: { src: { disk: true }, dst: { connId, serverId } },
      serverIds: [serverId],
      top: locals.map(p => ({ source: p, target: posix.join(dir, path.basename(p)) })),
    })
  })
  handle('files:fetch', (connId, paths) => transfer.fetch(connId, paths))
  // Upload button: pick files (or folders) on this computer
  handle('files:pick', async kind => {
    const r = await ctx.window.showOpenDialog({
      title: t('up.pick_title'),
      properties: [...pickable(kind, ctx.platform.isMac), 'multiSelections'],
    })
    return r.canceled ? [] : r.filePaths
  })
  // copy between two servers, straight from one connection to the other
  handle('transfer:copyToServer', async (connId, paths, serverId, dir) => {
    const from = connections.get(connId)?.server
    const opened = await fileConnections.resolve({ serverId })
    const to = opened && [...connections.values()].find(c => c.server?.id === serverId)?.server
    if (!from || !to) throw new Error(t('err.lost'))
    return queue.transfers.run(connId, 'copy', posix.basename(paths[0] ?? ''), {
      refs: { src: { connId, serverId: from.id }, dst: { serverId } },
      serverIds: [from.id, to.id],
      top: paths.map(p => ({ source: p, target: posix.join(dir, posix.basename(p)) })),
    })
  })
  registerPaste(ctx, queue)
  return queue
}

// Paste, drag and drop, "Move to…" and "Duplicate": copy or move files from one connection (a server, the local pane)
// to a folder of another one, or of the same one. On the same server a move is a rename; everything else goes
// through the transfer queue. A copy into the folder the files come from makes numbered copies ("name (1).ext").
// A move between two servers deletes the sources once copied, except those the user chose to skip.
import { posix } from 'node:path'
import type { PasteMode, PasteResult } from '@shared/files/types'
import type { AppContext } from '../../core/app-context'
import type { Connection, FileAccess } from '../../core/connections'
import { handle } from '../../core/ipc'
import { call } from '../../core/shell'
import { removePaths } from '../files/remove'
import { exists, isDirectory, stat } from '../files/sftp'
import type { TransferQueue } from './queue'
import transferFiles from './transfer-files'

type Open = Connection & { sftp: FileAccess; server: NonNullable<Connection['server']> }

const sameServer = (a: Connection, b: Connection) => a === b || (!!a.server?.id && a.server.id === b.server?.id)
const insideOf = (dir: string, p: string) => dir === p || dir.startsWith(p.replace(/\/+$/, '') + '/')

/** On the same server: a rename; names already taken in the folder are reported. */
async function renameInto(ctx: AppContext, files: FileAccess, paths: string[], dir: string): Promise<PasteResult> {
  if (!(await isDirectory(files, dir))) throw new Error(ctx.t('err.no_folder', { path: dir }))
  const taken: string[] = []
  for (const p of paths) {
    const target = posix.join(dir, posix.basename(p))
    if (target === p) continue
    if (await exists(files, target)) taken.push(posix.basename(p))
    else await call(files, 'rename', p, target)
  }
  if (taken.length) throw new Error(ctx.t('err.exists', { names: taken.join(', ') }))
  return { ok: true, renamed: true }
}

async function targetsOf(a: Open, b: Open, paths: string[], dir: string) {
  const side = transferFiles.sftpSide(b.sftp)
  const same = sameServer(a, b)
  const top: Array<{ source: string; target: string }> = []
  for (const source of paths) {
    let target = posix.join(dir, posix.basename(source))
    if (same && target === source)
      target = await transferFiles.uniqueTarget(side, target, (await stat(a.sftp, source)).isDirectory())
    top.push({ source, target })
  }
  return top
}

interface PasteRequest {
  from: string
  to: string
  paths: unknown
  dir: unknown
  mode: PasteMode
}

class Paste {
  constructor(
    private readonly ctx: AppContext,
    private readonly queue: TransferQueue,
  ) {}

  async run({ from, to, paths, dir, mode }: PasteRequest): Promise<PasteResult> {
    const a = this.open(from)
    const b = this.open(to)
    if (!Array.isArray(paths) || !paths.length || typeof dir !== 'string') return { ok: false }
    const sources = paths as string[]
    const same = sameServer(a, b)
    if (same && sources.some(p => insideOf(dir, p))) throw new Error(this.ctx.t('err.into_itself'))
    if (same && mode === 'move') return renameInto(this.ctx, b.sftp, sources, dir)
    const top = await targetsOf(a, b, sources, dir)
    const { ok, skipped } = await this.copy([from, a], [to, b], top)
    // a move between two connections: the sources go once copied, except those the user chose to skip
    if (ok && mode === 'move') {
      const kept = top.filter(x => skipped.some(source => insideOf(source, x.source)))
      await removePaths(
        this.ctx,
        from,
        top.filter(x => !kept.includes(x)).map(x => x.source),
      )
    }
    return { ok }
  }

  private open(connId: string): Open {
    const connection = this.ctx.connections.get(connId)
    if (!connection?.sftp || !connection.server) throw new Error(this.ctx.t('err.lost'))
    return connection as Open
  }

  /** Through the queue; resolves with what the user chose to skip. */
  private async copy(source: [string, Open], target: [string, Open], top: Array<{ source: string; target: string }>) {
    const [from, a] = source
    const [to, b] = target
    const running = this.queue.transfers.run(from, 'copy', posix.basename(top[0]?.source ?? ''), {
      refs: { src: { connId: from, serverId: a.server.id }, dst: { connId: to, serverId: b.server.id } },
      serverIds: [...new Set([a.server.id, b.server.id])],
      top,
    })
    const jobId = this.queue.lastJobId()
    const ok = await running
    const plan = (jobId && this.queue.job(jobId)?.plan) || []
    return { ok, skipped: plan.filter(item => item.skipped).map(item => item.source) }
  }
}

export function registerPaste(ctx: AppContext, queue: TransferQueue): void {
  const paste = new Paste(ctx, queue)
  // eslint-disable-next-line max-params -- the signature of the IPC contract
  handle('files:paste', (from, paths, to, dir, mode) => paste.run({ from, to, paths, dir, mode }))
}

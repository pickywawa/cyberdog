// The transfer engine: builds a job's plan, then copies it item by item. Finished items are skipped; the item that was
// in flight continues at the size already written when both ends can seek, if the source did not change; otherwise it
// is copied again from the start. A file that already exists at the target is handled as the user chooses
// (Transfers.conflict); folders are merged.
import { pipeline } from 'node:stream/promises'
import type { ConflictAction } from '@shared/transfers/types'
import type { FileAccess } from '../../core/connections'
import type { EndpointRef } from '../files/file-connections'
import type { Job, PlanItem } from './transfer-job'
import { diskSide, sftpSide, type Side, type SideInfo } from './transfer-sides'
import type { Transfers } from './transfers'

export { diskSide, sftpSide, type Side } from './transfer-sides'

export type Choice = { write: number } | { skip: true } | { rename: true }

interface Times {
  size?: number
  mtime?: number
}

/** SFTP dates have one-second precision */
const seconds = (ms: number | undefined) => Math.floor((ms || 0) / 1000)

/** What to do with a file whose target already exists, as the user chose. */
export function decide(action: ConflictAction | 'stop', src: Times, dst: Times, canResume: boolean): Choice {
  switch (action) {
    case 'overwrite':
      return { write: 0 }
    case 'newer':
      return !src.mtime || !dst.mtime || seconds(src.mtime) > seconds(dst.mtime) ? { write: 0 } : { skip: true }
    case 'size':
      return src.size !== dst.size ? { write: 0 } : { skip: true }
    case 'resume':
      return resumeChoice(src.size ?? 0, dst.size ?? 0, canResume)
    case 'rename':
      return { rename: true }
    default:
      return { skip: true }
  }
}

function resumeChoice(have: number, there: number, canResume: boolean): Choice {
  if (there === have) return { skip: true }
  return there < have && canResume ? { write: there } : { write: 0 }
}

/** "name (1).ext", "name (2).ext"… */
export function numbered(name: string, n: number, directory = false): string {
  const dot = directory ? -1 : name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

/** the first name not used in the target folder */
export async function uniqueTarget(side: Side, target: string, directory = false): Promise<string> {
  if ((await side.info(target)) === null) return target
  const dir = side.parent(target)
  const name = side.name(target)
  for (let n = 1; n < 10000; n++) {
    const candidate = side.join(dir, numbered(name, n, directory))
    if ((await side.info(candidate)) === null) return candidate
  }
  throw new Error('No free name for ' + target)
}

/** the session of an endpoint ({ serverId, connId } → sftp, { disk: true } → null), reconnecting when needed */
export type ResolveSession = (ref: EndpointRef, job: Job) => Promise<FileAccess | null> | FileAccess | null

interface Run {
  job: Job
  src: Side
  dst: Side
  resuming: boolean
  /** folders this run created: nothing in them can clash, no need to look */
  created: Set<string>
}

export class TransferEngine {
  constructor(
    private readonly transfers: Transfers,
    private readonly resolve: ResolveSession,
  ) {}

  /** runs (or, when resuming, continues) a job */
  async runJob(job: Job, resuming: boolean): Promise<void> {
    const run: Run = {
      ...{ job, resuming, created: new Set<string>() },
      ...{ src: await this.sideOf(job.refs.src, job), dst: await this.sideOf(job.refs.dst, job) },
    }
    const plan = job.plan ?? (await this.makePlan(run))
    for (const item of plan) {
      if (item.done) continue
      this.transfers.check(job)
      await this.runItem(run, item)
    }
    job.done = finishedBytes(job)
  }

  private async sideOf(ref: EndpointRef, job: Job): Promise<Side> {
    const session = await this.resolve(ref, job)
    return session ? sftpSide(session) : diskSide
  }

  /** the complete plan, made before writing; byte counts include nested folders */
  private async makePlan({ job, src, dst }: Run): Promise<PlanItem[]> {
    job.plan = []
    job.total = 0
    for (const top of job.top ?? []) await this.scan({ src, dst, job }, top.source, top.target, new Set())
    job.scanned = true
    this.transfers.emit(job, true)
    return job.plan
  }

  private async scan(run: Pick<Run, 'src' | 'dst' | 'job'>, source: string, target: string, ancestors: Set<string>) {
    const { src, dst, job } = run
    this.transfers.check(job)
    const st = await src.stat(source)
    const plan = job.plan as PlanItem[]
    if (!st.isDirectory) {
      plan.push({ source, target, size: st.size, mtime: st.mtime })
      job.total += st.size
      return
    }
    const canonical = await src.real(source)
    if (ancestors.has(canonical)) throw new Error('Directory symlink cycle: ' + source)
    const next = new Set([...ancestors, canonical])
    plan.push({ source, target, directory: true })
    for (const name of await src.list(source))
      await this.scan(run, src.join(source, name), dst.join(target, name), next)
  }

  private async runItem(run: Run, item: PlanItem): Promise<void> {
    const { dst, created } = run
    // synchronization: what was deleted locally goes on the server too
    if (item.op === 'delete') await dst.remove(item.target)
    else if (item.directory) {
      if ((await dst.info(item.target)) === null) created.add(item.target)
      await dst.mkdir(item.target)
    } else {
      const offset = await this.startOf(run, item)
      if (offset === null) return
      await this.copy(run, item, offset)
    }
    item.done = true
  }

  /** where the copy of a file starts; null when there is nothing to copy */
  private async startOf(run: Run, item: PlanItem): Promise<number | null> {
    if (run.resuming && item.started) return this.resumedOffset(run, item)
    if (run.created.has(run.dst.parent(item.target))) return 0
    const there = await run.dst.info(item.target)
    return there ? this.onConflict(run, item, there) : 0
  }

  private async resumedOffset({ src, dst }: Run, item: PlanItem): Promise<number | null> {
    const have = await dst.size(item.target)
    const now = await src.size(item.source)
    if (now !== item.size || have === null) return 0
    // it had completed just before the interruption
    if (have === item.size) {
      item.done = true
      return null
    }
    return have > 0 && have < item.size && src.canRead && dst.canWrite ? have : 0
  }

  private async onConflict({ job, src, dst }: Run, item: PlanItem, there: SideInfo): Promise<number | null> {
    const canResume = src.canRead && dst.canWrite
    const mine = { size: item.size, mtime: item.mtime }
    const action = await this.transfers.conflict(job, {
      ...{ name: src.name(item.source), path: item.target, source: mine },
      ...{ target: { size: there.size, mtime: there.mtime }, directory: there.isDirectory, canResume },
    })
    if (action === 'cancel') this.transfers.cancel(job.id)
    this.transfers.check(job)
    const choice = decide(action, mine, there, canResume)
    if ('skip' in choice) {
      Object.assign(item, { done: true, skipped: true })
      job.done = finishedBytes(job)
      this.transfers.emit(job)
      return null
    }
    if ('rename' in choice) {
      item.target = await uniqueTarget(dst, item.target)
      return 0
    }
    return choice.write
  }

  private async copy({ job, src, dst }: Run, item: PlanItem, offset: number): Promise<void> {
    item.started = true
    job.name = src.name(item.source)
    job.done = finishedBytes(job) + offset
    const writer = await dst.write(item.target, offset)
    const reader = src.read(item.source, offset)
    job.stream = writer
    reader.on('data', (chunk: Buffer) => {
      job.done += chunk.length
      this.transfers.emit(job)
    })
    try {
      await pipeline(reader, writer)
    } finally {
      job.stream = null
    }
    if (item.sync) await keepSyncState(dst, item)
  }
}

/** synchronization: the date is carried over and what the server now has is remembered for the next comparison */
async function keepSyncState(dst: Side, item: PlanItem): Promise<void> {
  if (dst.setTime && item.mtime) await dst.setTime(item.target, item.mtime).catch(() => {})
  const there = await dst.info(item.target)
  if (there) item.after = { size: there.size, mtime: there.mtime }
}

function finishedBytes(job: Job): number {
  return (job.plan ?? []).reduce((n, item) => n + (item.done && !item.directory ? item.size || 0 : 0), 0)
}

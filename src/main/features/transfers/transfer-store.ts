// The unfinished jobs remembered across restarts: they come back as "interrupted" and can be resumed.
import fs from 'node:fs'
import path from 'node:path'
import type { Job } from './transfer-job'

/** plans of very large trees are not remembered (they would make every save slow) */
const MAX_PLAN = 5000

const resumable = (job: Job | null): job is Job =>
  !!job && !!job.refs && !!(job.plan || job.top) && job.state !== 'done'

export function restoreJobs(file: string | null): Job[] {
  if (!file) return []
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Array<Job | null>
    return saved.filter(resumable).map(job => ({
      ...job,
      ...{ connId: null, state: 'interrupted', base: job.done, started: Date.now() },
      ...{ scanned: !!job.plan, priority: job.priority || 0 },
    }))
  } catch {
    return []
  }
}

/** the saved fields of a job: never its stream, its waiters or a question being asked */
function savedFields(job: Job): Partial<Job> {
  const {
    stream: _stream,
    sent: _sent,
    waiters: _waiters,
    stop: _stop,
    asking: _asking,
    abortAsk: _abort,
    ...saved
  } = job
  return saved
}

export function saveJobs(file: string, jobs: Iterable<Job>): void {
  const keep = [...jobs].filter(job => resumable(job) && (!job.plan || job.plan.length <= MAX_PLAN)).map(savedFields)
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (!keep.length) return fs.rmSync(file, { force: true })
    fs.writeFileSync(file + '.tmp', JSON.stringify(keep))
    fs.renameSync(file + '.tmp', file)
  } catch {
    // the queue keeps working without its memory
  }
}

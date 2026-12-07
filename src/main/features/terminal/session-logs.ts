// Terminal logs: what an SSH terminal displays is written, as plain text (log-text.ts), to a file of this computer,
// one file per terminal session (<folder>/<server>_<date>_<time>.log, readable by this user only). The editor shows
// a log while it grows: the window reads it from where it stopped and is told when it changes.
import fs from 'node:fs'
import path from 'node:path'
import { LogText } from './log-text'

/** the most a window reads at once: the end of a bigger log */
export const MAX_READ = 10 * 1024 * 1024
const NOTIFY_DELAY = 150

export interface LogRead {
  text: string
  /** the size of the file; the next read starts there */
  size: number
  /** the text replaces what was read before (the file shrank, or only its end was read) */
  reset: boolean
}

interface OpenLog {
  file: string
  out: fs.WriteStream
  text: LogText
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 2026-12-07_14-32-05 in the time of this computer */
export function stamp(date: Date): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return `${day}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
}

/** a server name as part of a file name */
export const fileLabel = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+|-+$/g, '')
    .slice(0, 60) || 'server'

export class TerminalLogs {
  private readonly open = new Map<string, OpenLog>()
  private readonly watchers = new Map<string, { watcher: fs.FSWatcher | null; count: number }>()
  private readonly timers = new Map<string, NodeJS.Timeout>()

  constructor(
    /** the folder of the logs (it may change in the settings) */
    private readonly root: () => string,
    /** a log changed: the windows that show it read it again */
    private readonly changed: (file: string) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** the log of a terminal session, if it is written */
  fileOf(id: string): string | null {
    return this.open.get(id)?.file ?? null
  }

  /** starts writing the log of a terminal session (nothing changes when it already is); -> its file */
  start(id: string, server: { name?: string; host: string; user?: string }): string {
    const current = this.open.get(id)
    if (current) return current.file
    const dir = this.root()
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const date = this.now()
    const base = `${fileLabel(server.name || server.host)}_${stamp(date)}`
    let file = path.join(dir, `${base}.log`)
    for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base}-${n}.log`)
    const target = server.user ? `${server.user}@${server.host}` : server.host
    fs.writeFileSync(file, `# Cyberdog · ${target} · ${date.toLocaleString()}\n\n`, { mode: 0o600, flag: 'wx' })
    const out = fs.createWriteStream(file, { flags: 'a' })
    out.on('error', error => {
      console.error('Terminal log:', error.message)
      this.open.delete(id)
    })
    this.open.set(id, { file, out, text: new LogText() })
    return file
  }

  /** what the terminal displayed */
  write(id: string, data: string): void {
    const log = this.open.get(id)
    if (!log) return
    const lines = log.text.push(data)
    if (lines) log.out.write(lines, () => this.notify(log.file))
  }

  /** the terminal session ended: its last line is written and the file closed */
  stop(id: string): void {
    const log = this.open.get(id)
    if (!log) return
    this.open.delete(id)
    const rest = log.text.end()
    log.out.end(rest || undefined, () => this.notify(log.file))
  }

  stopAll(): void {
    for (const id of [...this.open.keys()]) this.stop(id)
    for (const [file] of this.watchers) this.unwatch(file, true)
  }

  /** a file the window may read: a .log of the logs folder, or a log being written (the folder may have changed) */
  checked(file: unknown): string {
    if (typeof file !== 'string' || !file.endsWith('.log')) throw new Error('invalid')
    const resolved = path.resolve(file)
    const writing = [...this.open.values()].some(log => log.file === resolved)
    if (!writing && path.dirname(resolved) !== path.resolve(this.root())) throw new Error('invalid')
    return resolved
  }

  /** the text of a log from the byte `from` (what was added since the last read) */
  async read(file: unknown, from: unknown): Promise<LogRead> {
    const checked = this.checked(file)
    const { size } = await fs.promises.stat(checked)
    let start = Number.isSafeInteger(from) && (from as number) >= 0 ? (from as number) : 0
    let reset = start === 0 || start > size
    if (start > size) start = 0
    if (size - start > MAX_READ) {
      start = size - MAX_READ
      reset = true
    }
    const length = size - start
    const buffer = Buffer.alloc(length)
    const handle = await fs.promises.open(checked, 'r')
    try {
      const { bytesRead } = await handle.read(buffer, 0, length, start)
      let text = buffer.subarray(0, bytesRead).toString('utf8')
      // the end of a big log starts in the middle of a line: from the next one
      if (reset && start > 0) text = text.slice(text.indexOf('\n') + 1)
      return { text, size: start + bytesRead, reset }
    } finally {
      await handle.close()
    }
  }

  /** the window is told when the file changes (written here or by another program) */
  watch(file: unknown): void {
    const checked = this.checked(file)
    const known = this.watchers.get(checked)
    if (known) return void known.count++
    let watcher: fs.FSWatcher | null = null
    try {
      watcher = fs.watch(checked, () => this.notify(checked))
      watcher.on('error', () => watcher?.close())
    } catch {
      // a file system without notifications: the writes of this app still notify
    }
    this.watchers.set(checked, { watcher, count: 1 })
  }

  unwatch(file: unknown, all = false): void {
    const checked = this.checked(file)
    const known = this.watchers.get(checked)
    if (!known) return
    known.count = all ? 0 : known.count - 1
    if (known.count > 0) return
    known.watcher?.close()
    this.watchers.delete(checked)
  }

  /** several changes close together are told once */
  private notify(file: string): void {
    if (!this.watchers.has(file) || this.timers.has(file)) return
    this.timers.set(
      file,
      setTimeout(() => {
        this.timers.delete(file)
        this.changed(file)
      }, NOTIFY_DELAY),
    )
  }
}

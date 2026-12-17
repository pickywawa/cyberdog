// A side is one end of a copy: the local disk (OS paths) or an SFTP-like session (SFTP, FTP, S3, … or the local pane).
// canRead / canWrite tell whether a transfer can continue in the middle of a file on that end.
import { isSafeName } from '@shared/files/file-tools'
import fs from 'node:fs'
import path from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { FileAccess } from '../../core/connections'
import { call } from '../../core/shell'

const posix = path.posix

export interface SideInfo {
  isDirectory: boolean
  size: number
  /** ms */
  mtime: number
}

/** an entry of a folder with its size and date (synchronization) */
export interface SideEntry {
  name: string
  isLink: boolean
  isDirectory?: boolean
  size?: number
  mtime?: number
}

export interface Side {
  join(...parts: string[]): string
  name(p: string): string
  parent(p: string): string
  canRead: boolean
  canWrite: boolean
  stat(p: string): Promise<SideInfo>
  /** null when nothing is there */
  info(p: string): Promise<SideInfo | null>
  real(p: string): Promise<string>
  list(p: string): Promise<string[]>
  mkdir(p: string): Promise<unknown>
  size(p: string): Promise<number | null>
  read(p: string, start?: number): Readable
  /** may first look at what is there (SFTP keeps the mode of the file it overwrites) */
  write(p: string, start?: number): Writable | Promise<Writable>
  entries(p: string): Promise<SideEntry[]>
  remove(p: string): Promise<unknown>
  /** carries a date over (the local disk, SFTP) */
  setTime?(p: string, ms: number): Promise<unknown>
}

const WINDOWS = process.platform === 'win32'

/** A path on this computer under `dir`: each name must stay one component (no `..`, no separator), otherwise the
 * copy stops instead of writing outside the folder the user chose. */
export function localJoin(dir: string, ...names: string[]): string {
  const unsafe = names.find(name => !isSafeName(name, WINDOWS))
  if (unsafe !== undefined) throw new Error(`Unsafe file name: ${JSON.stringify(unsafe)}`)
  return path.join(dir, ...names)
}

/** SFTP gives seconds, fs a Date */
const msOf = (t: unknown): number => (typeof t === 'number' ? t * 1000 : Number(t) || 0)

async function diskEntry(dir: string, entry: fs.Dirent): Promise<SideEntry> {
  const st = await fs.promises.stat(path.join(dir, entry.name)).catch(() => null)
  if (!st) return { name: entry.name, isLink: true }
  const isDirectory = st.isDirectory()
  // a link is followed to a file, never to a folder
  return {
    ...{ name: entry.name, isLink: entry.isSymbolicLink() && isDirectory, isDirectory },
    ...{ size: isDirectory ? 0 : st.size, mtime: st.mtimeMs },
  }
}

export const diskSide: Side = {
  join: localJoin,
  name: path.basename,
  parent: path.dirname,
  canRead: true,
  canWrite: true,
  stat: async p => {
    const st = await fs.promises.stat(p)
    return { isDirectory: st.isDirectory(), size: st.size, mtime: st.mtimeMs }
  },
  info: p => diskSide.stat(p).catch(() => null),
  real: p => fs.promises.realpath(p),
  list: p => fs.promises.readdir(p),
  mkdir: p => fs.promises.mkdir(p, { recursive: true }),
  size: p =>
    fs.promises.stat(p).then(
      st => st.size,
      () => null,
    ),
  read: (p, start) => fs.createReadStream(p, start ? { start } : {}),
  write: (p, start) => fs.createWriteStream(p, start ? { flags: 'r+', start } : {}),
  entries: async p => Promise.all((await fs.promises.readdir(p, { withFileTypes: true })).map(d => diskEntry(p, d))),
  remove: p => fs.promises.rm(p, { recursive: true, force: true }),
  setTime: (p, ms) => fs.promises.utimes(p, ms / 1000, ms / 1000),
}

interface RemoteStats {
  isDirectory(): boolean
  isSymbolicLink?(): boolean
  size: number
  mode?: number
  mtime: unknown
}

interface RemoteEntry {
  filename: string
  attrs: Partial<RemoteStats>
}

type Session = Omit<FileAccess, 'createReadStream'> & {
  canResume?: { read?: boolean; write?: boolean }
  createReadStream(path: string, options?: object): Readable
  createWriteStream?(path: string, options?: object): Writable
}

/** a new file is rw-r--r--, as scp and sftp leave it */
const NEW_FILE_MODE = 0o644

/** without . and .., nor a name no server can really hold (a `/` in it: a malicious server's path traversal) */
const realEntries = (list: RemoteEntry[]) => list.filter(e => isSafeName(e.filename, false))

/** an SFTP-like session as a side */
export class SftpSide implements Side {
  readonly join = posix.join
  readonly name = posix.basename
  readonly parent = posix.dirname
  readonly canRead: boolean
  readonly canWrite: boolean
  /** keeps the local date on the server, so that the next comparison sees the file as unchanged (SFTP only) */
  readonly setTime?: (p: string, ms: number) => Promise<unknown>

  constructor(private readonly s: Session) {
    this.canRead = s.canResume?.read ?? true
    this.canWrite = s.canResume?.write ?? true
    if (typeof s.utimes === 'function')
      this.setTime = (p, ms) => this.call('utimes', p, Math.floor(ms / 1000), Math.floor(ms / 1000))
  }

  private call<T>(method: string, ...args: unknown[]): Promise<T> {
    return call<T>(this.s, method, ...args)
  }

  async stat(p: string): Promise<SideInfo> {
    const st = await this.call<RemoteStats>('stat', p)
    return { isDirectory: st.isDirectory(), size: st.size, mtime: msOf(st.mtime) }
  }

  info(p: string): Promise<SideInfo | null> {
    return this.stat(p).catch(() => null)
  }

  real(p: string): Promise<string> {
    return this.call('realpath', p)
  }

  async list(p: string): Promise<string[]> {
    return realEntries(await this.call<RemoteEntry[]>('readdir', p)).map(e => e.filename)
  }

  /** already there is fine; a missing parent is created first */
  async mkdir(p: string): Promise<void> {
    try {
      await this.call('mkdir', p)
    } catch (error) {
      const st = await this.call<RemoteStats>('stat', p).catch(() => null)
      if (st?.isDirectory()) return
      const parent = posix.dirname(p)
      if (st || parent === p || (await this.info(parent))) throw error
      await this.mkdir(parent)
      await this.call('mkdir', p)
    }
  }

  size(p: string): Promise<number | null> {
    return this.call<RemoteStats>('stat', p).then(
      st => st.size,
      () => null,
    )
  }

  read(p: string, start?: number): Readable {
    return this.s.createReadStream(p, start ? { start } : {})
  }

  /** ssh2 fchmods every file it writes to the mode it is given (666 by default, past the server's umask, issue #8):
   * a file that is overwritten or resumed keeps its own mode, as with scp and sftp, a new one gets rw-r--r-- */
  async write(p: string, start?: number): Promise<Writable> {
    if (!this.s.createWriteStream) throw new Error('Cannot write here')
    const there = await this.call<RemoteStats>('stat', p).catch(() => null)
    const mode = there?.mode === undefined ? NEW_FILE_MODE : there.mode & 0o7777
    return this.s.createWriteStream(p, start ? { flags: 'r+', start, mode } : { mode })
  }

  async entries(p: string): Promise<SideEntry[]> {
    return realEntries(await this.call<RemoteEntry[]>('readdir', p)).map(e => ({
      ...{ name: e.filename, isLink: !!e.attrs.isSymbolicLink?.(), isDirectory: !!e.attrs.isDirectory?.() },
      ...{ size: e.attrs.size || 0, mtime: msOf(e.attrs.mtime) },
    }))
  }

  /** a file, or a folder and everything in it; nothing there is fine */
  async remove(p: string): Promise<void> {
    const st = await this.call<RemoteStats>('lstat', p).catch(() => null)
    if (!st) return
    if (!st.isDirectory()) return void (await this.call('unlink', p))
    for (const e of realEntries(await this.call<RemoteEntry[]>('readdir', p)))
      await this.remove(posix.join(p, e.filename))
    await this.call('rmdir', p)
  }
}

export const sftpSide = (s: FileAccess): Side => new SftpSide(s as unknown as Session)

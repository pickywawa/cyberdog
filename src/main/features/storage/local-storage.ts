// The local file system (or a mounted folder) behind the same backend interface as the remote protocols: the local
// pane, and SMB shares, which the operating system mounts. Paths are POSIX-style ('/a/b'); on Windows '/' lists the
// drives and '/C:/Users' maps to 'C:\Users'.
import fs from 'node:fs'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { notFound, storageError, type Backend, type Entry, type Stat } from './backend'

const posix = path.posix

const wrap = (error: unknown, p: string): unknown =>
  (error as NodeJS.ErrnoException).code === 'ENOENT' ? notFound(p) : error

export interface LocalOptions {
  /** the folder the backend is confined to (default: the whole file system) */
  root?: string
  /** tests */
  platform?: string
  /** hides and cleans up the "._name" companions macOS writes next to files on network shares */
  appleDouble?: boolean
}

export interface LocalBackend extends Backend {
  nativePath(p: string): string
}

const DRIVE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

/** broken symbolic links stay listable */
const statOf = (file: string) => fs.promises.stat(file).catch(() => fs.promises.lstat(file))

class LocalStorage implements LocalBackend {
  readonly resumableWrite = true
  private readonly win: boolean
  private readonly root?: string
  private readonly appleDouble: boolean

  constructor({ root, platform = process.platform, appleDouble = false }: LocalOptions) {
    this.win = platform === 'win32'
    this.root = root
    this.appleDouble = appleDouble
  }

  nativePath = (p: string): string => {
    const clean = posix.resolve('/', p)
    if (this.root) return path.join(this.root, ...clean.split('/').filter(Boolean))
    if (!this.win) return clean
    const m = /^\/([A-Za-z]:)(\/.*)?$/.exec(clean)
    if (!m) throw notFound(p)
    return path.win32.normalize((m[1] ?? '') + (m[2] || '/'))
  }

  private entry(name: string, st: fs.Stats): Entry {
    const dir = st.isDirectory()
    const owner = this.win ? {} : { mode: st.mode & 0o7777, user: String(st.uid), group: String(st.gid) }
    return { name, dir, size: dir ? 0 : st.size, mtime: st.mtimeMs, ...owner }
  }

  /** Windows without a root: '/' is the list of drives */
  private isDrives(p: string): boolean {
    return this.win && !this.root && posix.resolve('/', p) === '/'
  }

  async ping(): Promise<void> {
    await fs.promises.stat(this.root || (this.win ? process.env.SystemDrive + '\\' : '/'))
  }

  async stat(p: string): Promise<Stat> {
    if (this.isDrives(p)) return { dir: true }
    try {
      const { name: _name, ...stat } = this.entry('', await fs.promises.stat(this.nativePath(p)))
      return stat
    } catch (error) {
      throw wrap(error, p)
    }
  }

  async list(p: string): Promise<Entry[]> {
    if (this.isDrives(p))
      return DRIVE_LETTERS.filter(l => fs.existsSync(`${l}:\\`)).map(l => ({
        name: l + ':',
        dir: true,
        size: 0,
        mtime: 0,
      }))
    const dir = this.nativePath(p)
    const names = await fs.promises.readdir(dir).catch((error: unknown) => {
      throw wrap(error, p)
    })
    const out: Array<Entry | null> = []
    for (let i = 0; i < names.length; i += 64)
      out.push(...(await Promise.all(names.slice(i, i + 64).map(n => this.listed(dir, n)))))
    return out.filter((e): e is Entry => !!e && !this.isCompanion(e.name, names))
  }

  /** an entry; null when it vanished or cannot be read */
  private async listed(dir: string, name: string): Promise<Entry | null> {
    try {
      return this.entry(name, await statOf(path.join(dir, name)))
    } catch {
      return null
    }
  }

  private isCompanion(name: string, names: string[]): boolean {
    return this.appleDouble && name.startsWith('._') && names.includes(name.slice(2))
  }

  mkdir(p: string): Promise<unknown> {
    return fs.promises.mkdir(this.nativePath(p))
  }

  async remove(p: string, dir?: boolean): Promise<void> {
    const file = this.nativePath(p)
    try {
      await (dir ? fs.promises.rmdir(file) : fs.promises.unlink(file))
    } catch (error) {
      throw wrap(error, p)
    }
    if (this.appleDouble)
      await fs.promises.unlink(path.join(path.dirname(file), '._' + path.basename(file))).catch(() => {})
  }

  async move(a: string, b: string): Promise<void> {
    try {
      await fs.promises.rename(this.nativePath(a), this.nativePath(b))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw wrap(error, a)
      // another volume
      await fs.promises.cp(this.nativePath(a), this.nativePath(b), {
        recursive: true,
        errorOnExist: true,
        force: false,
      })
      await fs.promises.rm(this.nativePath(a), { recursive: true })
    }
  }

  put(p: string, body: Buffer | string): Promise<void> {
    return fs.promises.writeFile(this.nativePath(p), Buffer.from(body))
  }

  putFile(p: string, file: string): Promise<void> {
    return fs.promises.copyFile(file, this.nativePath(p))
  }

  /** start: byte offset (resume); the stream reports a missing file through its 'error' event */
  async get(p: string, start = 0): Promise<Readable> {
    const file = this.nativePath(p)
    const st = await fs.promises.stat(file).catch((error: unknown) => {
      throw wrap(error, p)
    })
    if (st.isDirectory()) throw storageError('Is a directory: ' + p, 'EISDIR')
    return fs.createReadStream(file, { start })
  }

  /** offset > 0 continues an interrupted upload: the file is kept and written from that position */
  putStream(p: string, stream: Readable, offset = 0): Promise<void> {
    return pipeline(stream, fs.createWriteStream(this.nativePath(p), offset ? { flags: 'r+', start: offset } : {}))
  }

  chmod(p: string, mode: number): Promise<void> {
    return fs.promises.chmod(this.nativePath(p), mode)
  }
}

export function local(options: LocalOptions = {}): LocalBackend {
  return new LocalStorage(options)
}

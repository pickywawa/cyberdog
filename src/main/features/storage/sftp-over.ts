// A storage backend behind the callback API of an ssh2 SFTP session, so that the file explorer, the transfers and
// the editing work unchanged on every protocol.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough, type Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Backend, Entry, Stat } from './backend'

const posix = path.posix
const norm = (p: string) => posix.resolve('/', p)

type Callback<T> = (error: Error | null, value?: T) => void

/** an async function as a Node-style callback one */
function callback<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
  return (...args: [...A, Callback<T>]): void => {
    const done = args.pop() as Callback<T>
    fn(...(args as unknown as A)).then(value => done(null, value), done)
  }
}

export interface Attributes {
  size: number
  /** seconds, as SFTP gives them */
  mtime: number
  mode: number
  uid: number
  gid: number
  isDirectory(): boolean
  isFile(): boolean
  isSymbolicLink(): boolean
}

const attrs = (e: Stat): Attributes => ({
  ...{ size: e.size || 0, mtime: Math.floor((e.mtime || 0) / 1000), uid: 0, gid: 0 },
  mode: (e.dir ? 0o40000 : 0o100000) | (e.mode ?? (e.dir ? 0o755 : 0o644)),
  isDirectory: () => !!e.dir,
  isFile: () => !e.dir,
  isSymbolicLink: () => false,
})

/** longname follows the `ls -l` layout (owner and group in columns 3 and 4) when the server reports them */
const longname = (e: Entry) =>
  e.user ? `${e.dir ? 'd' : '-'}--------- 1 ${e.user} ${e.group || e.user} ${e.size || 0} Jan 1 00:00 ${e.name}` : ''

/** uploads as the data arrives (FTP) */
function streamingWriter(be: Backend & Required<Pick<Backend, 'putStream'>>, p: string, start: number): Writable {
  const pass = new PassThrough()
  const sent = be.putStream(p, pass, start)
  sent.catch(() => {})
  const writer = new Writable({
    write: (chunk, _encoding, next) => (pass.write(chunk) ? next() : pass.once('drain', next)),
    final: cb => {
      pass.end()
      sent.then(() => cb(), cb)
    },
    destroy: (error, cb) => {
      pass.destroy(error || undefined)
      cb(error)
    },
  })
  sent.catch((error: Error) => writer.destroy(error))
  return writer
}

/** the others need a known size: the stream is staged in a temporary file and sent on finish; the file is the
 * user's alone, since the temporary folder is shared by every account on Linux */
function stagedWriter(be: Backend, p: string): Writable {
  const tmp = path.join(os.tmpdir(), 'cyberdog-up-' + crypto.randomUUID())
  const file = fs.createWriteStream(tmp, { mode: 0o600, flags: 'wx' })
  const cleanup = () => fs.rm(tmp, { force: true }, () => {})
  const send = async (cb: (error?: Error | null) => void) => {
    try {
      await be.putFile(p, tmp)
      cb()
    } catch (error) {
      cb(error as Error)
    } finally {
      cleanup()
    }
  }
  const writer = new Writable({
    write: (chunk, _encoding, next) => (file.write(chunk) ? next() : file.once('drain', next)),
    final: cb => file.end(() => void send(cb)),
    destroy: (error, cb) => {
      file.destroy()
      cleanup()
      cb(error)
    },
  })
  file.on('error', error => writer.destroy(error))
  return writer
}

export interface SftpFacade {
  [method: string]: unknown
  end(): void
  createReadStream(p: string, options?: { start?: number }): Readable
  createWriteStream(p: string, options?: { start?: number }): Writable
  canResume: { read: boolean; write: boolean }
  link?(p: string, seconds: number): Promise<string>
}

async function writeFile(be: Backend, p: string, data: Buffer | string, flag?: string): Promise<void> {
  const exists = () =>
    be.stat(norm(p)).then(
      () => true,
      () => false,
    )
  if (flag === 'wx' && (await exists())) throw Object.assign(new Error('File exists: ' + p), { code: 'EEXIST' })
  await be.put(norm(p), Buffer.from(data))
}

export function sftpOver(be: Backend): SftpFacade {
  const stat = callback(async (p: string) => attrs(await be.stat(norm(p))))
  const readdir = callback(async (p: string) =>
    (await be.list(norm(p))).map(e => ({ filename: e.name, longname: longname(e), attrs: attrs(e) })),
  )
  const chmod = be.chmod?.bind(be)
  const link = be.link?.bind(be)
  return {
    end: () => void be.close?.(),
    realpath: callback(async (p: string) => norm(p)),
    ...{ stat, lstat: stat, readdir },
    ...(chmod ? { chmod: callback((p: string, mode: number) => chmod(norm(p), mode)) } : {}),
    ...(link ? { link: (p: string, seconds: number) => link(norm(p), seconds) } : {}),
    mkdir: callback((p: string) => be.mkdir(norm(p))),
    rmdir: callback((p: string) => be.remove(norm(p), true)),
    unlink: callback((p: string) => be.remove(norm(p), false)),
    rename: callback((a: string, b: string) => be.move(norm(a), norm(b))),
    writeFile(p: string, data: Buffer | string, options: { flag?: string } | Callback<void>, cb?: Callback<void>) {
      const done = (cb ?? options) as Callback<void>
      const flag = typeof options === 'function' ? undefined : options.flag
      writeFile(be, p, data, flag).then(() => done(null), done)
    },
    fastGet: callback(async (remote: string, local: string) =>
      pipeline(await be.get(norm(remote)), fs.createWriteStream(local)),
    ),
    fastPut: callback((local: string, remote: string) => be.putFile(norm(remote), local)),
    /** start: byte offset (resume); backends that cannot start mid-file are not asked to (see canResume) */
    createReadStream(p: string, options: { start?: number } = {}) {
      const out = new PassThrough()
      be.get(norm(p), options.start || 0).then(
        res => {
          res.on('error', error => out.destroy(error))
          res.pipe(out)
        },
        (error: Error) => out.destroy(error),
      )
      return out
    },
    /** continuing a transfer: reads can restart anywhere; writes only where the backend appends to a partial file */
    canResume: { read: true, write: !!be.resumableWrite },
    createWriteStream(p: string, options: { start?: number } = {}) {
      if (be.putStream)
        return streamingWriter(be as Backend & Required<Pick<Backend, 'putStream'>>, norm(p), options.start || 0)
      return stagedWriter(be, norm(p))
    },
  }
}

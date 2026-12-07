// FTP / FTPS. A small pool of control connections lets a listing run while a transfer is in progress (an FTP
// connection handles one command at a time).
import path from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { Client, type FileInfo } from 'basic-ftp'
import { notFound, storageError, type Backend, type Entry, type Stat } from './backend'
import { ProxySocket, type Proxy } from './proxy'

const posix = path.posix
const MAX_CONNECTIONS = 3

export interface FtpConfig {
  host: string
  port?: number
  security?: 'none' | 'explicit' | 'implicit' | string
  insecureTls?: boolean
  proxy?: Proxy
}

export interface FtpCredentials {
  user: string
  secret: string
}

function ftpError(error: unknown): unknown {
  const e = error as { code?: number; message: string }
  if ([530, 331, 332, 532].includes(e.code ?? 0)) return storageError('Authentication failure', 'EACCES')
  if (e.code === 550) return storageError(e.message.replace(/^\d+\s*/, '') || 'No such file', 'ENOENT', 404)
  return error
}

function entry(f: FileInfo): Entry {
  const p = f.permissions
  return {
    ...{ name: f.name, dir: f.isDirectory || f.isSymbolicLink, size: f.size, mtime: f.modifiedAt ? +f.modifiedAt : 0 },
    ...(p ? { mode: (p.user << 6) | (p.group << 3) | p.world } : {}),
    ...(f.user ? { user: f.user } : {}),
    ...(f.group ? { group: f.group } : {}),
  }
}

/** the control connections */
class Pool {
  private readonly idle: Client[] = []
  private readonly waiting: Array<(client: Client) => void> = []
  private total = 0
  closed = false

  constructor(private readonly connect: () => Promise<Client>) {}

  async acquire(): Promise<Client> {
    if (this.closed) throw new Error('Connection closed')
    for (let c = this.idle.pop(); c; c = this.idle.pop()) {
      if (!c.closed) return c
      this.total--
    }
    if (this.total >= MAX_CONNECTIONS) return new Promise(resolve => this.waiting.push(resolve))
    this.total++
    try {
      return await this.connect()
    } catch (error) {
      this.total--
      throw ftpError(error)
    }
  }

  release(c: Client): void {
    if (c.closed || this.closed) {
      this.total--
      c.close()
      const next = this.waiting.shift()
      if (next) this.acquire().then(next, () => {})
      return
    }
    const next = this.waiting.shift()
    if (next) next(c)
    else this.idle.push(c)
  }

  close(): void {
    this.closed = true
    for (const c of this.idle.splice(0)) c.close()
  }
}

class Ftp implements Backend {
  readonly resumableWrite = true
  private readonly pool: Pool

  constructor(
    private readonly cfg: FtpConfig,
    private readonly creds: FtpCredentials,
  ) {
    this.pool = new Pool(() => this.connect())
  }

  private async connect(): Promise<Client> {
    const { host, port, security, insecureTls, proxy } = this.cfg
    const c = new Client(30000)
    if (proxy) {
      // control and data connections both go through the proxy
      const ftp = c.ftp as unknown as { _newSocket(): ProxySocket; reset(): void }
      ftp._newSocket = () => new ProxySocket(proxy)
      ftp.reset()
    }
    try {
      await c.access({
        ...{ host, port, user: this.creds.user, password: this.creds.secret },
        secure: security === 'implicit' ? 'implicit' : security !== 'none',
        secureOptions: { host, rejectUnauthorized: !insecureTls },
      })
    } catch (error) {
      c.close()
      throw error
    }
    return c
  }

  /** runs fn on a free connection; one retry when a pooled connection had silently timed out */
  private async use<T>(fn: (c: Client) => Promise<T>, retry = true): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const c = await this.pool.acquire()
      try {
        return await fn(c)
      } catch (error) {
        if (retry && attempt === 0 && c.closed && !this.pool.closed) continue
        throw ftpError(error)
      } finally {
        this.pool.release(c)
      }
    }
  }

  /** runs a command on the absolute path */
  private on(p: string, fn: (c: Client, path: string) => Promise<unknown>, retry = true): Promise<void> {
    return this.use(async c => void (await fn(c, await c.protectWhitespace(p))), retry)
  }

  async ping(): Promise<void> {
    await this.use(c => c.pwd())
  }

  async stat(p: string): Promise<Stat> {
    if (p === '/') return { dir: true }
    const name = posix.basename(p)
    const found = (await this.list(posix.dirname(p))).find(x => x.name === name)
    if (!found) throw notFound(p)
    return found
  }

  list(p: string): Promise<Entry[]> {
    return this.use(async c =>
      (await c.list(await c.protectWhitespace(p))).filter(f => f.name !== '.' && f.name !== '..').map(entry),
    )
  }

  mkdir(p: string): Promise<void> {
    return this.on(p, (c, path) => c.send('MKD ' + path))
  }

  remove(p: string, dir?: boolean): Promise<void> {
    return this.on(p, (c, path) => (dir ? c.removeEmptyDir(path) : c.remove(path)))
  }

  chmod(p: string, mode: number): Promise<void> {
    return this.on(p, (c, path) => c.send(`SITE CHMOD ${(mode & 0o7777).toString(8).padStart(3, '0')} ${path}`))
  }

  move(a: string, b: string): Promise<void> {
    return this.use(async c => void (await c.rename(await c.protectWhitespace(a), await c.protectWhitespace(b))))
  }

  put(p: string, body: Buffer | string): Promise<void> {
    return this.on(p, (c, path) => c.uploadFrom(Readable.from([Buffer.from(body)]), path))
  }

  /** streams straight to the server (no staging file), so the progress follows the network; offset > 0 appends to
   * the partial remote file (APPE), which must already hold exactly that many bytes */
  putStream(p: string, stream: Readable, offset = 0): Promise<void> {
    return this.on(p, (c, path) => (offset ? c.appendFrom(stream, path) : c.uploadFrom(stream, path)), false)
  }

  putFile(p: string, file: string): Promise<void> {
    return this.on(p, (c, path) => c.uploadFrom(file, path))
  }

  /** streams the download through a pass-through; the connection is held until the transfer ends or is destroyed */
  get(p: string, start = 0): Promise<Readable> {
    const out = new PassThrough()
    let handedOut = false
    return new Promise((resolve, reject) => {
      this.on(
        p,
        async (c, path) => {
          // fails early (550) when the file is missing, before any data flows
          await c.size(path)
          handedOut = true
          resolve(out)
          await c.downloadTo(out, path, start)
        },
        false,
      ).then(
        () => out.end(),
        (error: Error) => (handedOut ? out.destroy(error) : reject(error)),
      )
    })
  }

  close(): void {
    this.pool.close()
  }
}

export function ftp(cfg: FtpConfig, creds: FtpCredentials): Backend {
  return new Ftp(cfg, creds)
}

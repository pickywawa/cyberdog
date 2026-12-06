// Open connections, by id: an SSH session (SFTP, terminal) or a storage back-end that speaks the SFTP interface.
import type { FoundInstance } from '../../shared/databases/discovery'
import fs from 'node:fs'
import path from 'node:path'
import type { CertificateScan } from '@shared/ops/types'
import type { StoredServer } from '@shared/servers/types'
import type { CommandClient } from './shell'
import type { WindowHost } from './window-host'

/** SFTP-like file access: ssh2's SFTPWrapper, or object-storage.js over S3, FTP, WebDAV, the local disk… */
export interface FileAccess {
  end?(): void
  link?(path: string, seconds: number): Promise<string>
  symlink?: unknown
  readlink?: unknown
  createReadStream(path: string): NodeJS.ReadableStream & { destroy(error?: Error): void }
  [method: string]: unknown
}

/** The local disk back-end of the local pane. */
export interface LocalDisk {
  nativePath(path: string): string
}

export interface SshClient extends CommandClient {
  end(): void
  on(event: string, listener: (...args: unknown[]) => void): unknown
  once(event: string, listener: (...args: unknown[]) => void): unknown
  connectMs?: number
  [member: string]: unknown
}

export interface ShellStream {
  write(data: string): void
  setWindow(rows: number, cols: number, height: number, width: number): void
  on(event: string, listener: (...args: unknown[]) => void): unknown
}

export interface Pty {
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(): void
}

export interface Connection {
  client?: SshClient
  sftp?: FileAccess
  stream?: ShellStream
  pty?: Pty
  local?: LocalDisk
  server?: StoredServer
  connectMs?: number
  /** temporary folders of files opened in an external editor */
  tmp: string[]
  // what the operations panels learnt about this server, kept while it is connected
  certificates?: CertificateScan
  dockerSudo?: boolean
  kubeSudo?: boolean
  kubeBin?: string
  dbSudo?: 'nopass' | 'pass' | 'no'
  dbInstances?: Map<string, FoundInstance>
}

export type ConnectionInit = Omit<Connection, 'tmp'> & { tmp?: string[] }

export class ConnectionRegistry {
  private readonly items = new Map<string, Connection>()
  /** called when a connection goes away (its transfers are cancelled) */
  onDrop: (id: string) => void = () => {}

  constructor(
    private readonly window: WindowHost,
    private readonly lostMessage: () => string,
  ) {}

  add(id: string, init: ConnectionInit): Connection {
    const connection: Connection = { tmp: [], ...init }
    this.items.set(id, connection)
    return connection
  }

  /** Map-like access for the JavaScript modules (local terminal, workspace extension). */
  set(id: string, init: ConnectionInit): this {
    this.add(id, init)
    return this
  }

  has(id: string): boolean {
    return this.items.has(id)
  }

  [Symbol.iterator](): IterableIterator<[string, Connection]> {
    return this.items.entries()
  }

  get(id: string): Connection | undefined {
    return this.items.get(id)
  }

  values(): IterableIterator<Connection> {
    return this.items.values()
  }

  entries(): IterableIterator<[string, Connection]> {
    return this.items.entries()
  }

  /** The file access of a connection, or "connection lost". */
  files(id: string): FileAccess {
    const sftp = this.items.get(id)?.sftp
    if (!sftp) throw new Error(this.lostMessage())
    return sftp
  }

  /** An SSH connection able to run commands, or "connection lost". */
  shell(id: string): Connection & { client: SshClient } {
    const connection = this.items.get(id)
    if (!connection?.client) throw new Error(this.lostMessage())
    return connection as Connection & { client: SshClient }
  }

  /** An open connection to this server with file access, if any. */
  findOpen(serverId: string): string | undefined {
    for (const [id, connection] of this.items) if (connection.server?.id === serverId && connection.sftp) return id
    return undefined
  }

  /** Forgets a connection: removes its temporary files and tells the window. */
  drop(id: string): void {
    const connection = this.items.get(id)
    if (!connection) return
    this.onDrop(id)
    this.items.delete(id)
    for (const dir of connection.tmp) {
      for (const file of fs.readdirSync(dir)) fs.unwatchFile(path.join(dir, file))
      fs.rmSync(dir, { recursive: true, force: true })
    }
    this.window.send('conn:closed', id)
  }

  /** Closes everything at quit (unmounts SMB shares). */
  closeAll(): void {
    for (const connection of this.items.values()) {
      try {
        connection.pty?.kill()
        connection.sftp?.end?.()
      } catch {
        // already closed
      }
    }
  }
}

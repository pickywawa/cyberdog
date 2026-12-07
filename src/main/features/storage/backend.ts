// The interface every storage protocol implements (S3, Azure, WebDAV, FTP, SMB, cloud drives, the local disk), made to
// look like an SFTP session by sftp-over.ts. Paths are POSIX-style and absolute ('/a/b').
import type { Readable } from 'node:stream'

export interface Entry {
  name: string
  dir: boolean
  size?: number
  /** ms */
  mtime?: number
  mode?: number
  user?: string
  group?: string
}

export type Stat = Omit<Entry, 'name'> & { name?: string }

export interface Backend {
  /** checks the connection and the credentials */
  ping(): Promise<void>
  stat(p: string): Promise<Stat>
  list(p: string): Promise<Entry[]>
  mkdir(p: string): Promise<unknown>
  remove(p: string, dir?: boolean): Promise<unknown>
  move(a: string, b: string): Promise<unknown>
  put(p: string, body: Buffer | string): Promise<unknown>
  putFile(p: string, file: string): Promise<unknown>
  /** start: byte offset (resume) */
  get(p: string, start?: number): Promise<Readable>
  /** uploads as the data arrives (no staging file); offset > 0 continues a partial file */
  putStream?(p: string, stream: Readable, offset?: number): Promise<unknown>
  /** an interrupted upload can continue in the middle of the file */
  resumableWrite?: boolean
  chmod?(p: string, mode: number): Promise<unknown>
  /** a shared link valid `seconds` */
  link?(p: string, seconds: number): Promise<string>
  close?(): unknown
}

export type StorageError = Error & { code?: string | number; status?: number; ownerChanged?: boolean; oauth?: string }

export function storageError(message: string, code: string, status?: number): StorageError {
  return Object.assign(new Error(message), { code, ...(status ? { status } : {}) })
}

export const notFound = (p: string): StorageError => storageError('No such file: ' + p, 'ENOENT', 404)

export const DIR: Stat = Object.freeze({ dir: true })

/** Files above this size are sent in parts (S3 multipart upload, Azure block list, drive upload sessions). */
export const PART = 64 * 1024 * 1024

export interface Part {
  n: number
  start: number
  /** inclusive */
  end: number
}

export const partsOf = (size: number, part: number): Part[] =>
  Array.from({ length: Math.ceil(size / part) }, (_, i) => ({
    n: i + 1,
    start: i * part,
    end: Math.min(size, (i + 1) * part) - 1,
  }))

/** "/bucket/key/name" → the first segment and the rest; with a fixed first segment, the whole path is the rest */
export function splitRoot(p: string, fixed: string): { root: string; key: string } {
  const parts = p.split('/').filter(Boolean)
  return fixed ? { root: fixed, key: parts.join('/') } : { root: parts[0] || '', key: parts.slice(1).join('/') }
}

// Typed calls on a file access (ssh2's SFTP, or a storage back-end speaking the same interface).
import type { FileAccess } from '../../core/connections'
import { call } from '../../core/shell'

export interface FileStat {
  mode: number
  size: number
  mtime: number | Date
  uid: number
  gid: number
  isDirectory(): boolean
  isSymbolicLink?(): boolean
}

export interface DirEntry {
  filename: string
  longname: string
  attrs: { mode: number; size: number; mtime: number; uid: number; gid: number }
}

const TYPE_MASK = 0o170000
export const S_IFDIR = 0o040000
export const S_IFLNK = 0o120000
export const fileType = (mode: number): number => mode & TYPE_MASK

export const stat = (files: FileAccess, path: string): Promise<FileStat> => call(files, 'stat', path)
export const lstat = (files: FileAccess, path: string): Promise<FileStat> => call(files, 'lstat', path)

export const exists = (files: FileAccess, path: string): Promise<boolean> =>
  stat(files, path).then(
    () => true,
    () => false,
  )

export const isDirectory = (files: FileAccess, path: string): Promise<boolean> =>
  stat(files, path).then(
    st => st.isDirectory(),
    () => false,
  )

/** The entries of a folder, without "." and "..". */
export async function readdir(files: FileAccess, path: string): Promise<DirEntry[]> {
  const entries = await call<DirEntry[]>(files, 'readdir', path)
  return entries.filter(e => e.filename !== '.' && e.filename !== '..')
}

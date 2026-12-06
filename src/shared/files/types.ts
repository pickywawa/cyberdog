// Files on a connection (a server, or this computer in the local pane).

export interface FileEntry {
  name: string
  size: number
  mtime: number
  mode: number
  uid: number
  gid: number
  owner: string | number
  group: string | number
  isDir: boolean
  isLink: boolean
}

export interface DirectoryListing {
  path: string
  entries: FileEntry[]
  /** A file named in the requested path: the folder is listed and the file selected. */
  selected?: string
}

export interface OpenedConnection {
  id: string
  home: string
}

export interface SystemUser {
  name: string
  uid: number
  gid?: number
}

export interface Ownership {
  uid: number
  gid: number
  mode: number
  users: SystemUser[]
}

export interface FileAttributes {
  mode?: string
  uid?: number
  gid?: number
}

export interface SelectionInfo {
  size: number
  files: number
  dirs: number
  partial: boolean
  /** symbolic link -> its target */
  links: Record<string, string>
}

export type ChmodScope = 'all' | 'files' | 'dirs'
export type PasteMode = 'copy' | 'move'

export interface PasteResult {
  ok: boolean
  renamed?: boolean
}

export interface SearchHit {
  isDir: boolean
  path: string
}

export type ArchiveFormat = 'zip' | 'tar.gz' | 'tar.bz2' | 'tar.xz' | 'tar' | string

export interface EditorFile {
  text: string
  encoding: string
  /** the line ending used most */
  eol: 'lf' | 'crlf'
  /** several kinds of line endings: saving writes a single one back */
  mixedEol: boolean
  mtime: number
  size: number
}

export type EditorReadResult = EditorFile | { error: 'directory' | 'binary' } | { error: 'too_big'; size: number }

export type EditorWriteResult = { mtime: number; size: number } | { conflict: true }

export interface CommandOutput {
  code: number
  out: string
}

export interface MonacoWorkers {
  editor?: string
  json?: string
  css?: string
  html?: string
  ts?: string
}

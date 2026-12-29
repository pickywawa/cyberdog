// How the explorer shows a file: its columns, type, extension, permissions, size and date, and the order of the rows.
import type { FileEntry } from '@shared/files/types'
import { language, t } from '../../i18n'

export type ColumnKey = 'name' | 'size' | 'mtime' | 'owner' | 'group' | 'mode' | 'type' | 'ext'

export const COLUMNS: ReadonlyArray<readonly [ColumnKey, string]> = [
  ['name', 'col.name'],
  ['size', 'col.size'],
  ['mtime', 'col.modified'],
  ['owner', 'col.owner'],
  ['group', 'col.group'],
  ['mode', 'col.perms'],
  ['type', 'col.type'],
  ['ext', 'col.ext'],
]

/** the columns a storage without owners and permissions (FTP, S3, drives…) does not show */
export const OWNERSHIP_COLUMNS: ReadonlySet<ColumnKey> = new Set(['owner', 'group', 'mode'])

export interface SortOrder {
  key: ColumnKey
  /** 1 ascending, -1 descending */
  dir: 1 | -1
}

type Named = Pick<FileEntry, 'name' | 'isDir'> & Partial<Pick<FileEntry, 'isLink'>>

export function typeOf(entry: Named): string {
  if (entry.isLink) return t('type.link')
  return t(entry.isDir ? 'type.folder' : 'type.file')
}

export function extOf(entry: Named): string {
  const dot = entry.name.lastIndexOf('.')
  return !entry.isDir && dot > 0 ? entry.name.slice(dot + 1).toLowerCase() : ''
}

const kindLetter = (entry: Pick<FileEntry, 'isDir' | 'isLink'>): string => {
  if (entry.isLink) return 'l'
  return entry.isDir ? 'd' : '-'
}

/** drwxr-xr-x */
export function permsOf(entry: Pick<FileEntry, 'isDir' | 'isLink' | 'mode'>): string {
  const triplet = (shift: number) =>
    ['r', 'w', 'x'].map((letter, index) => ((entry.mode >> shift) & (4 >> index) ? letter : '-')).join('')
  return kindLetter(entry) + [6, 3, 0].map(triplet).join('')
}

/** 0755 */
export const octalOf = (mode: number): string => (mode & 0o7777).toString(8).padStart(4, '0')

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

export function sizeOf(bytes: number): string {
  let size = bytes
  let unit = 0
  while (size >= 1024 && unit < UNITS.length - 1) {
    size /= 1024
    unit++
  }
  return `${unit ? size.toFixed(1) : size} ${UNITS[unit]}`
}

export const dateOf = (ms: number, style: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' }) =>
  new Date(ms).toLocaleString(language(), style)

/** made once per language: without it, sorting 15,000 names takes half a second */
const collators = new Map<string, Intl.Collator>()
function collator(): Intl.Collator {
  const lang = language()
  let found = collators.get(lang)
  if (!found) collators.set(lang, (found = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' })))
  return found
}

export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator().compare(String(a), String(b))
}

function sortValue(entry: FileEntry, key: ColumnKey): unknown {
  if (key === 'type') return typeOf(entry)
  if (key === 'ext') return extOf(entry)
  return entry[key]
}

/** folders first, then the column chosen */
export function sortEntries(entries: readonly FileEntry[], { key, dir }: SortOrder): FileEntry[] {
  return [...entries].sort(
    (a, b) => Number(b.isDir) - Number(a.isDir) || compareValues(sortValue(a, key), sortValue(b, key)) * dir,
  )
}

/** a path in a folder (the folder of a remote server always uses '/') */
export const joinPath = (dir: string, name: string): string => (dir === '/' ? '' : dir) + '/' + name

export const parentOf = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/'

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** '/', '/var', '/var/log' for '/var/log' */
export function pathSteps(path: string): string[] {
  const parts = path.split('/').filter(Boolean)
  return ['/', ...parts.map((_, index) => '/' + parts.slice(0, index + 1).join('/'))]
}

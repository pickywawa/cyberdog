// Small pure helpers of the file explorer: name filters, file URLs, type-to-select.

export interface FileFilter {
  enabled: boolean
  /** names to hide: "*.log, node_modules" (commas or spaces, * and ? wildcards, case-insensitive) */
  patterns: string
  /** hide the names starting with a dot */
  dotfiles: boolean
}

export function rules(patterns: string | null | undefined): RegExp[] {
  return String(patterns || '')
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(
      pattern =>
        new RegExp(
          '^' +
            pattern
              .replace(/[.+^${}()|[\]\\]/g, '\\$&')
              .replace(/\*/g, '.*')
              .replace(/\?/g, '.') +
            '$',
          'i',
        ),
    )
}

export const active = (filter: FileFilter | null | undefined): boolean =>
  !!filter?.enabled && (!!filter.dotfiles || rules(filter.patterns).length > 0)

/** the entries the filter keeps (folders and files alike) */
export function apply<T extends { name: string }>(entries: readonly T[], filter: FileFilter): T[] {
  if (!active(filter)) return [...entries]
  const list = rules(filter.patterns)
  return entries.filter(
    entry => !((filter.dotfiles && entry.name.startsWith('.')) || list.some(rule => rule.test(entry.name))),
  )
}

/** a saved server as the interface sees it: the fields its address is made of */
export interface UrlServer {
  type?: string
  host?: string
  port?: number | string
  user?: string
  url?: string
  bucket?: string
  security?: string
}

const encode = (path: string): string =>
  path
    .split('/')
    .map(part => encodeURIComponent(part).replace(/%3A/gi, ':'))
    .join('/')
const withSlash = (path: string): string => (path.startsWith('/') ? path : '/' + path)
const login = (user?: string): string => (user ? encodeURIComponent(user) + '@' : '')
const portOf = (value: number | string | undefined, standard: number): string =>
  value && Number(value) !== standard ? ':' + value : ''
const trimmed = (url?: string): string => String(url || '').replace(/\/+$/, '')

function ftpUrl(server: UrlServer, path: string): string {
  const schemes: Record<string, string> = { none: 'ftp', implicit: 'ftps' }
  const scheme = schemes[server.security ?? ''] ?? 'ftpes'
  return `${scheme}://${login(server.user)}${server.host}${portOf(server.port, scheme === 'ftps' ? 990 : 21)}${path}`
}

const URLS: Record<string, (server: UrlServer, path: string, bucket: string) => string> = {
  ssh: (s, path) => `sftp://${login(s.user)}${s.host}${portOf(s.port, 22)}${path}`,
  ftp: ftpUrl,
  webdav: (s, path) => trimmed(s.url) + path,
  s3: (_s, path, bucket) => `s3:/${bucket}${path}`,
  smb: (s, path, bucket) => `smb://${s.host}${bucket}${path}`,
  azure: (s, path, bucket) => (trimmed(s.url) || `https://${s.user}.blob.core.windows.net`) + bucket + path,
  azurefiles: (s, path, bucket) => (trimmed(s.url) || `https://${s.user}.file.core.windows.net`) + bucket + path,
  local: (_s, path) => 'file://' + path,
}

/** the address of a file (Copy URL); null when the protocol has none that means something (cloud drives) */
export function fileUrl(server: UrlServer, path: string): string | null {
  const url = URLS[server.type || 'ssh']
  const bucket = server.bucket ? '/' + encodeURIComponent(server.bucket) : ''
  return url ? url(server, encode(withSlash(path || '/')), bucket) : null
}

/**
 * Type to select: one letter cycles through the names starting with it; more letters select the first name starting
 * with them. names: the rows in display order; current: the row selected -> the row to select, or -1.
 */
export function typeAhead(names: string[], query: string, current: number | null): number {
  const typed = String(query || '').toLocaleLowerCase()
  const count = names.length
  if (!typed || !count) return -1
  const starts = (index: number): boolean => !!names[index]?.toLocaleLowerCase().startsWith(typed)
  const cycling = typed.length === 1 && current != null && current >= 0 && current < count && starts(current)
  const from = cycling ? (current as number) + 1 : 0
  for (let step = 0; step < count; step++) {
    const index = (from + step) % count
    if (starts(index)) return index
  }
  return -1
}

/**
 * A name a server or a storage lists, usable as one component of a path: never empty, `.` or `..`, without `/` or
 * NUL, and on Windows without `\` nor only dots and spaces (Windows drops trailing ones, so `.. ` would be `..`).
 * A malicious server could otherwise list `../../.zshrc` and have a download write outside the chosen folder.
 */
export function isSafeName(name: unknown, windows: boolean): name is string {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return false
  if (name.includes('/') || name.includes('\0')) return false
  return !windows || (!name.includes('\\') && !/^[. ]+$/.test(name))
}

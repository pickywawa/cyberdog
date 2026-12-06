// What the readers of other clients' bookmarks share: the entry they return and the INI helpers. Every reader is pure:
// text in, entries out (the disk is read by client-sources.ts).

/**
 * What happened to the password: 'ok' (read), 'none' (nothing saved), 'master' (a master password would unlock it),
 * 'wrong' (the master password given did not), 'locked' (encrypted in a way Cyberdog cannot read), 'external' (kept in
 * the system keychain or the client's own vault), 'legacy' (an old format that is not supported).
 */
export type PasswordState = 'ok' | 'none' | 'master' | 'wrong' | 'locked' | 'external' | 'legacy'

/** a jump host (OpenSSH ProxyJump), in dialing order */
export interface Jump {
  name: string
  host: string
  port: number
  user: string
  key?: string
}

/** a bookmark read: type 'ssh' | 'ftp' | 's3' | 'webdav' | 'azure' | 'azurefiles' | 'dropbox' | 'onedrive' | 'gdrive' */
export interface Entry {
  name: string
  group?: string
  type: string
  host: string
  port?: number
  user?: string
  key?: string
  security?: string
  url?: string
  region?: string
  bucket?: string
  pass?: string
  pw: PasswordState
  jumps?: Jump[]
}

/** an entry before its password is known */
export type Draft = Omit<Entry, 'pw' | 'name' | 'host'> & Partial<Pick<Entry, 'pw' | 'name' | 'host'>>

const MAX = 8e6

export function checkSize(text: unknown): void {
  if (String(text).length > MAX) throw new Error('Import exceeds 8 MB')
}

/** folder names joined as a group path: "Prod / Web" */
export const joinGroup = (parts: unknown[]): string | undefined =>
  parts
    .map(part => String(part || '').trim())
    .filter(Boolean)
    .join(' / ') || undefined

export function httpsUrl(host: string, port: number | string | undefined, secure = true, path = ''): string {
  const fallback = secure ? 443 : 80
  const portPart = port && Number(port) !== fallback ? ':' + port : ''
  const pathPart = path && path !== '/' ? '/' + String(path).replace(/^\/+/, '') : ''
  return `${secure ? 'https' : 'http'}://${host}${portPart}${pathPart}`
}

export const passwordState = (pass: unknown): PasswordState => (pass ? 'ok' : 'none')

/** %xx sequences decoded, the text kept when they are not valid */
export function decodeText(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

export interface IniSection {
  name: string
  /** by lower-case key */
  values: Record<string, string>
  /** in the file's order, with the key as written */
  order: Array<[string, string]>
}

/** INI text (WinSCP, PuTTY, MobaXterm, rclone) as its sections */
export function ini(text: string): IniSection[] {
  const sections: IniSection[] = []
  let current: IniSection | null = null
  for (const line of String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    const header = line.match(/^\s*\[(.+)\]\s*$/)
    if (header) {
      current = { name: header[1] as string, values: Object.create(null) as Record<string, string>, order: [] }
      sections.push(current)
      continue
    }
    const entry = current && line.match(/^\s*([^;#=\s][^=]*?)\s*=(.*)$/)
    if (!current || !entry) continue
    const [key, value] = [entry[1] as string, (entry[2] as string).trim()]
    current.values[key.toLowerCase()] = value
    current.order.push([key, value])
  }
  return sections
}

/** the header of a registry key in `reg query` output: [prefix\subkey], or [-] for a key outside the root */
function regSection(line: string, root: string, prefix: string): string {
  const key = line.trim()
  if (!key.toLowerCase().startsWith(root.toLowerCase())) return '[-]'
  const rel = key.slice(root.length).replace(/^\\/, '')
  if (rel) return `[${prefix ? prefix + '\\' : ''}${rel}]`
  return prefix ? `[${prefix}]` : '[-]'
}

/** `reg query <root> /s` output -> INI text with one [prefix\subkey] section per key (REG_DWORD in decimal) */
export function regToIni(output: string, root: string, prefix: string): string {
  const lines: string[] = []
  for (const line of String(output).split(/\r?\n/)) {
    if (/^HKEY_/i.test(line)) {
      lines.push(regSection(line, root, prefix))
      continue
    }
    const value = line.match(/^\s{2,}(.+?)\s{2,}(REG_\w+)\s{2,}(.*)$/) || line.match(/^\s{2,}(.+?)\s{2,}(REG_\w+)\s*$/)
    if (!value) continue
    const text = value[3] ?? ''
    lines.push(`${value[1]}=${value[2] === 'REG_DWORD' ? parseInt(text, 16) : text}`)
  }
  return lines.join('\n')
}

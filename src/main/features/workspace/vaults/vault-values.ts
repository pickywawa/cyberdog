// Checking what vaults are given and reading what they answer: references, paths, URLs, and the fields of an item
// reduced to what an SSH connection needs.

/** the connection details read from a vault item */
export interface VaultSecret {
  host: string
  user: string
  port: string
  password: string
  privateKey: string
  passphrase: string
}

/** which field of an item holds each detail (when its name is not the usual one) */
export type Mapping = Partial<Record<keyof VaultSecret, string>>

export type Values = Record<string, unknown>

export const fail = (code: string): never => {
  throw new Error('vault.' + code)
}

export const text = (v: unknown, max = 4096): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** a reference given to a vault or its command-line tool: no control character, never an option */
export function ref(value: unknown): string {
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  const bad = typeof value !== 'string' || !value || value.length > 2048 || /[\x00-\x1f]/.test(value)
  if (bad || (value as string).startsWith('-')) fail('invalid')
  return value as string
}

/** a path of a vault's API, each segment encoded; no empty, "." or ".." segment */
export function segments(value: string, allowEmpty = false): string {
  if (value === '' && allowEmpty) return ''
  ref(value)
  const parts = value.split('/')
  if (parts.some(s => !s || s === '.' || s === '..')) fail('invalid')
  return parts.map(encodeURIComponent).join('/')
}

/** a vault server's address: https, nothing but the origin */
export function endpoint(value: unknown): string {
  let u: URL
  try {
    u = new URL(String(value))
  } catch {
    return fail('url_error')
  }
  const extra = u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')
  if (u.protocol !== 'https:' || extra) fail('url_error')
  return u.origin
}

/** host, port and user from an ssh:// or sftp:// URL */
export function targetFromURL(value: unknown): Values {
  try {
    const u = new URL(String(value))
    if (['ssh:', 'sftp:'].includes(u.protocol))
      return { host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || '22', user: decodeURIComponent(u.username) }
  } catch {
    // not a URL
  }
  return {}
}

interface Field {
  id?: string
  label?: string
  name?: string
  value?: unknown
  type?: string
}

interface CliItem {
  fields?: Field[]
  login?: { username?: unknown; password?: unknown; uris?: { uri?: string }[] }
  sshKey?: { privateKey?: string }
  urls?: { href?: string }[]
  [field: string]: unknown
}

const SSH_URL = /^s(?:sh|ftp):\/\//i

/** the ssh:// address of a 1Password or Bitwarden item */
const sshUri = (item: CliItem): string | undefined =>
  item.login?.uris?.find(u => SSH_URL.test(u.uri || ''))?.uri || item.urls?.find(u => SSH_URL.test(u.href || ''))?.href

function bitwardenValues(item: CliItem, values: Values): void {
  if (item.login?.username !== undefined) values.username = item.login.username
  if (item.login?.password !== undefined) values.password = item.login.password
  if (item.sshKey?.privateKey) values.private_key = item.sshKey.privateKey
}

/** the named values of a 1Password or Bitwarden item (HashiCorp items are already) */
export function fieldsOf(item: CliItem, provider: string): Values {
  if (provider === 'hashicorp') return item
  const values: Values = Object.create(null) as Values
  for (const f of item.fields || []) for (const key of [f.id, f.label, f.name]) if (key) values[key] = f.value
  if (provider === 'bitwarden') bitwardenValues(item, values)
  const uri = sshUri(item)
  if (uri) fromSshUri(values, uri)
  return values
}

/** host, port and user from the item's ssh:// address, when its fields do not say */
function fromSshUri(values: Values, uri: string): void {
  try {
    const u = new URL(uri)
    values.host ||= u.hostname.replace(/^\[|\]$/g, '')
    values.port ||= u.port || '22'
    values.username ||= decodeURIComponent(u.username)
  } catch {
    // not a URL
  }
}

const NAMES: Record<keyof VaultSecret, string[]> = {
  host: ['host', 'hostname', 'server', 'address'],
  user: ['username', 'user', 'login'],
  port: ['port'],
  password: ['password', 'pass'],
  privateKey: ['private_key', 'privateKey'],
  passphrase: ['passphrase'],
}

/** an item's values -> the connection details, by the mapping or by the usual field names */
export function normalize(values: Values, mapping: Mapping = {}): VaultSecret {
  const pick = (key: keyof VaultSecret): string => {
    const mapped = mapping[key]
    if (mapped) return text(values[mapped], 262144)
    const name = NAMES[key].find(n => typeof values[n] === 'string' || typeof values[n] === 'number')
    return name ? String(values[name]) : ''
  }
  return {
    host: pick('host'),
    user: pick('user'),
    port: pick('port') || '22',
    password: pick('password'),
    privateKey: pick('privateKey'),
    passphrase: pick('passphrase'),
  }
}

/** a secret's text: a JSON object of fields, or the password alone */
export function secretObject(value: unknown): Values {
  if (typeof value !== 'string') return fail('response')
  try {
    const data: unknown = JSON.parse(value)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Values
  } catch {
    // the password alone
  }
  return { password: value }
}

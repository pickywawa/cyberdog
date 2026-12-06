// The connection type of a server: 'ssh' (the default: SFTP and a terminal) or a files-only type (ftp, s3, azure,
// azurefiles, webdav, smb, dropbox, onedrive, gdrive), whose fields the form sends are checked here.
import type { ServerType, StoredServer } from './types'

export const isShell = (server: { type?: string }): boolean => !server.type || server.type === 'ssh'

const DRIVES: Readonly<Record<string, string>> = {
  dropbox: 'www.dropbox.com',
  onedrive: 'graph.microsoft.com',
  gdrive: 'www.googleapis.com',
}
export const TYPES: readonly string[] = ['ftp', 's3', 'azure', 'azurefiles', 'webdav', 'smb', ...Object.keys(DRIVES)]

export interface S3Preset {
  url?: (region: string) => string
  region?: string
}

/** S3 presets: their endpoint and default region; '' is AWS (or any endpoint typed by hand, such as MinIO) */
export const S3_PRESETS: Readonly<Record<string, S3Preset>> = {
  '': {},
  gcs: { url: () => 'https://storage.googleapis.com', region: 'auto' },
  b2: { url: region => `https://s3.${region}.backblazeb2.com`, region: 'us-west-004' },
  wasabi: { url: region => `https://s3.${region}.wasabisys.com`, region: 'us-east-1' },
  do: { url: region => `https://${region}.digitaloceanspaces.com`, region: 'nyc3' },
  scaleway: { url: region => `https://s3.${region}.scw.cloud`, region: 'fr-par' },
}
const FTP_SECURITY = ['none', 'explicit', 'implicit']
const WEBDAV_AUTH = ['auto', 'basic', 'digest', 'bearer']
const PROXY_TYPES = ['none', 'http', 'socks5']

/** the fields of a files-only server, checked */
export type StorageFields = Partial<StoredServer> & { type: ServerType; host: string; port: number }
type Fields = Partial<StoredServer>
/** what the form (or an imported file) sends: unchecked */
type Draft = { [key: string]: unknown }

function check(valid: unknown): void {
  if (!valid) throw new Error('invalid_server')
}

/** a text of at most max characters, without control characters, trimmed */
function text(value: unknown, max: number): string {
  const found = value ?? ''
  check(typeof found === 'string' && found.length <= max && !/[\x00-\x1f]/.test(found)) // eslint-disable-line no-control-regex
  return (found as string).trim()
}

function portOf(value: unknown, fallback: number): number {
  const port = value === undefined || value === '' ? fallback : Number(value)
  check(Number.isInteger(port) && port >= 1 && port <= 65535)
  return port
}

const isHost = (host: string): boolean => !!host && !/[\s/@]/.test(host)

/** the outbound proxy of every type that speaks TCP itself (SMB goes through the operating system) */
function proxyFields(d: Draft): Fields {
  const proxyType = (d.proxyType || 'none') as NonNullable<StoredServer['proxyType']>
  check(PROXY_TYPES.includes(proxyType))
  if (proxyType === 'none') return { proxyType, proxyHost: '', proxyPort: '', proxyUser: '' }
  const proxyHost = text(d.proxyHost, 255)
  check(isHost(proxyHost))
  const proxyPort = portOf(d.proxyPort, proxyType === 'http' ? 8080 : 1080)
  return { proxyType, proxyHost, proxyPort, proxyUser: text(d.proxyUser, 128) }
}

function ftpFields(d: Draft, proxy: Fields): StorageFields {
  const host = text(d.host, 255)
  const security = (d.security || 'explicit') as string
  check(isHost(host) && FTP_SECURITY.includes(security))
  const port = portOf(d.port, security === 'implicit' ? 990 : 21)
  return { type: 'ftp', host, port, security, insecureTls: security !== 'none' && !!d.insecureTls, ...proxy }
}

function smbFields(d: Draft): StorageFields {
  const host = text(d.host, 255)
  const share = text(d.bucket, 80)
  const domain = text(d.domain, 64)
  check(isHost(host) && !host.includes('\\') && share && !/[\\/:*?"<>|]/.test(share) && /^[\w.-]*$/.test(domain))
  return { type: 'smb', host, port: portOf(d.port, 445), bucket: share, domain }
}

function driveFields(type: ServerType, d: Draft, proxy: Fields): StorageFields {
  const clientId = text(d.clientId, 200)
  const tenant = type === 'onedrive' ? text(d.tenant, 128) : ''
  check((!clientId || /^[\w.@-]+$/.test(clientId)) && (!tenant || /^[\w.-]+$/.test(tenant)))
  return { type, host: DRIVES[type] ?? '', port: 443, clientId, ...(type === 'onedrive' ? { tenant } : {}), ...proxy }
}

/** an S3 bucket: its preset, region and profile (the AWS CLI's) */
function s3Fields(d: Draft, bucket: string): Fields & { region: string; preset: string } {
  const preset = text(d.preset, 20)
  check(Object.hasOwn(S3_PRESETS, preset))
  const region = text(d.region, 40) || S3_PRESETS[preset]?.region || 'us-east-1'
  const profile = text(d.profile, 64)
  check(!profile || /^[\w.@ -]+$/.test(profile))
  check(/^[a-z0-9-]+$/i.test(region) && (!bucket || /^[a-z0-9][a-z0-9._-]*$/i.test(bucket)))
  return { region, bucket, preset, virtualHost: !!d.virtualHost, profile }
}

/** an Azure container or share: its storage account, and the Entra ID application when it signs in with one */
function azureFields(d: Draft, bucket: string): Fields & { account: string } {
  check(!bucket || /^[a-z0-9][a-z0-9-]*$/.test(bucket))
  const account = text(d.user, 64)
  check(!account || /^[a-z0-9]+$/i.test(account))
  const tenant = text(d.tenant, 128)
  const clientId = text(d.clientId, 36)
  check((!tenant || /^[\w.-]+$/.test(tenant)) && (!clientId || /^[0-9a-f-]{36}$/i.test(clientId)))
  return { account, bucket, azureAuth: d.azureAuth === 'entra' ? 'entra' : 'key', tenant, clientId }
}

/** the endpoint typed, or the one of the S3 preset or of the Azure account */
function defaultUrl(type: ServerType, s3: ReturnType<typeof s3Fields> | null, account: string): string {
  if (s3) return (S3_PRESETS[s3.preset]?.url ?? (region => `https://s3.${region}.amazonaws.com`))(s3.region)
  if (!account) return ''
  return `https://${account.toLowerCase()}.${type === 'azure' ? 'blob' : 'file'}.core.windows.net`
}

/** an http(s) endpoint without credentials, query or fragment */
function endpoint(url: string): URL {
  let found: URL
  try {
    found = new URL(url)
  } catch {
    throw new Error('invalid_server')
  }
  check(['http:', 'https:'].includes(found.protocol) && !found.username && !found.password)
  check(!found.search && !found.hash)
  return found
}

/** S3, Azure and WebDAV: an endpoint over HTTP */
function httpFields(type: ServerType, d: Draft, proxy: Fields): StorageFields {
  const bucket = text(d.bucket, 63)
  const s3 = type === 's3' ? s3Fields(d, bucket) : null
  const { account = '', ...azure } = type === 'azure' || type === 'azurefiles' ? azureFields(d, bucket) : {}
  const authMethod = (d.authMethod || 'auto') as string
  check(type !== 'webdav' || WEBDAV_AUTH.includes(authMethod))
  const url = endpoint(text(d.url, 2048) || defaultUrl(type, s3, account))
  return {
    type,
    url: url.origin + url.pathname.replace(/\/+$/, ''),
    host: url.host,
    port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
    ...s3,
    ...azure,
    ...(type === 'webdav' ? { authMethod, insecureTls: url.protocol === 'https:' && !!d.insecureTls } : {}),
    ...proxy,
  }
}

/** the checked storage fields of a files-only server (type, url, host, port…), null for SSH */
export function storageFields(d: Draft): StorageFields | null {
  const type = (d.type || 'ssh') as ServerType
  if (type === 'ssh') return null
  check(TYPES.includes(type))
  if (type === 'smb') return smbFields(d)
  const proxy = proxyFields(d)
  if (type === 'ftp') return ftpFields(d, proxy)
  return type in DRIVES ? driveFields(type, d, proxy) : httpFields(type, d, proxy)
}

// "Open in Finder / File Explorer / Files": the server is handed to the file manager of this computer, which mounts it
// with its own client, when that client speaks the protocol. Nothing is mounted by Cyberdog itself:
// - macOS: SMB through an smb:// URL (Finder), WebDAV through AppleScript's `mount volume` (Finder has no URL for it);
// - Windows: SMB and WebDAV through UNC paths (the WebDAV one goes through the WebClient service);
// - Linux: SFTP, FTP, SMB and WebDAV through gvfs / KIO URLs (sftp://, ftp://, smb://, dav(s)://).
// The system client knows nothing of Cyberdog's bastions, proxies, bearer tokens or untrusted certificates: such
// servers are not offered. It asks for the password itself (and may keep it in the system keychain).
import type { ServerFields } from '../servers/types'

export type SystemOpen =
  /** a URL the file manager mounts (shell.openExternal) */
  | { kind: 'url'; url: string }
  /** a UNC path opened in File Explorer */
  | { kind: 'unc'; path: string }
  /** macOS WebDAV: `mount volume url`, then `path` opened inside the volume */
  | { kind: 'mount'; url: string; user: string; path: string }

type Server = Pick<
  ServerFields,
  'type' | 'host' | 'port' | 'user' | 'url' | 'bucket' | 'domain' | 'security' | 'insecureTls' | 'proxyType'
> & { authMethod?: string; networkAccess?: { mode: string } }

/** the label of the menu entry on each system */
const LABELS: Readonly<Record<string, string>> = { darwin: 'sysopen.finder', win32: 'sysopen.explorer' }
export const systemOpenLabel = (platform: string): string => LABELS[platform] ?? 'sysopen.files'

const segments = (p: string): string[] => p.split('/').filter(s => s && s !== '.' && s !== '..')
const urlPath = (p: string): string => segments(p).map(encodeURIComponent).join('/')
const portPart = (port: number | undefined, fallback: number): string => (port && port !== fallback ? ':' + port : '')
const userPart = (user?: string): string => (user ? encodeURIComponent(user) + '@' : '')

/** only servers reached directly, without anything the system client could not reproduce */
function reachable(server: Server): boolean {
  if (server.networkAccess?.mode && server.networkAccess.mode !== 'direct') return false
  return !server.proxyType || server.proxyType === 'none'
}

function smb(server: Server, platform: string, path: string): SystemOpen | null {
  const share = server.bucket || ''
  if (!share) return null
  if (platform === 'win32') {
    if (server.port && server.port !== 445) return null
    return { kind: 'unc', path: ['', '', server.host, share, ...segments(path)].join('\\') }
  }
  const domain = server.domain ? encodeURIComponent(server.domain) + ';' : ''
  const who = server.user ? domain + userPart(server.user) : ''
  const rest = urlPath(path)
  const url = `smb://${who}${server.host}${portPart(server.port, 445)}/${encodeURIComponent(share)}`
  return { kind: 'url', url: rest ? `${url}/${rest}` : url }
}

function webdav(server: Server, platform: string, path: string): SystemOpen | null {
  if (server.authMethod === 'bearer' || server.insecureTls || !server.url) return null
  let base: URL
  try {
    base = new URL(server.url)
  } catch {
    return null
  }
  const secure = base.protocol === 'https:'
  const basePath = segments(decodeURIComponent(base.pathname))
  const all = [...basePath, ...segments(path)]
  if (platform === 'darwin')
    return { kind: 'mount', url: base.origin + base.pathname.replace(/\/+$/, ''), user: server.user || '', path }
  if (platform === 'win32') {
    // \\host@SSL@port\DavWWWRoot\path: DavWWWRoot names the root of the site when no folder follows the host
    const port = Number(base.port)
    const host = base.hostname + (secure ? '@SSL' : '') + (port ? '@' + port : '')
    return { kind: 'unc', path: ['', '', host, 'DavWWWRoot', ...all].join('\\') }
  }
  const rest = all.map(encodeURIComponent).join('/')
  return { kind: 'url', url: `${secure ? 'davs' : 'dav'}://${userPart(server.user)}${base.host}/${rest}` }
}

/** how this computer's file manager opens `path` on the server; null when it cannot */
export function systemOpen(server: Server, platform: string, path = '/'): SystemOpen | null {
  if (!reachable(server) || !server.host) return null
  const type = server.type || 'ssh'
  if (type === 'smb') return smb(server, platform, path)
  if (type === 'webdav') return webdav(server, platform, path)
  // SFTP and FTP: only Linux's file managers (gvfs, KIO) speak them; Finder reads FTP only, File Explorer neither
  if (platform !== 'linux') return null
  if (type === 'ssh')
    return {
      kind: 'url',
      url: `sftp://${userPart(server.user)}${server.host}${portPart(server.port, 22)}/${urlPath(path)}`,
    }
  if (type === 'ftp' && (!server.security || server.security === 'none'))
    return {
      kind: 'url',
      url: `ftp://${userPart(server.user)}${server.host}${portPart(server.port, 21)}/${urlPath(path)}`,
    }
  return null
}

/** an AppleScript string literal */
export const appleScriptString = (s: string): string => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'

/** the AppleScript that mounts a WebDAV volume and prints its POSIX path */
export const mountScript = (url: string, user: string): string =>
  `POSIX path of (mount volume ${appleScriptString(url)}${user ? ' as user name ' + appleScriptString(user) : ''})`

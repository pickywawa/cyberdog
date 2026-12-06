// A Cyberduck bookmark (.duck, an XML plist) as a server; null for a protocol Cyberdog does not open. The passwords
// stay in the system keychain (pw: 'external').
import type { Entry } from './common'

type Bookmark = Record<string, string>
type Base = Pick<Entry, 'name' | 'host' | 'user' | 'pw'>

const unxml = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** the flat key/string pairs (nested dicts are left aside: no field read here lives in one) */
function bookmarkOf(xml: string): Bookmark {
  const bookmark: Bookmark = {}
  for (const [, key, value] of xml.matchAll(/<key>([^<]+)<\/key>\s*<string>([^<]*)<\/string>/g))
    bookmark[key as string] ??= unxml(value as string)
  return bookmark
}

/** ftp is plain, ftp-tls is FTPS (implicit on port 990, explicit otherwise) */
function ftp(base: Base, bookmark: Bookmark, port: number | undefined): Entry {
  const ftpPort = port || 21
  let security = 'none'
  if (bookmark.Protocol === 'ftp-tls') security = ftpPort === 990 ? 'implicit' : 'explicit'
  return { ...base, port: ftpPort, type: 'ftp', security }
}

function webdav(base: Base, bookmark: Bookmark, port: number | undefined): Entry {
  const secure = bookmark.Protocol === 'davs'
  const portPart = port && port !== (secure ? 443 : 80) ? ':' + port : ''
  const path = (bookmark.Path || '').replace(/^\/+/, '')
  return {
    ...base,
    type: 'webdav',
    url: `${secure ? 'https' : 'http'}://${base.host}${portPart}${path ? '/' + path : ''}`,
  }
}

const READERS: Record<string, (base: Base, bookmark: Bookmark, port: number | undefined) => Entry> = {
  ftp,
  'ftp-tls': ftp,
  sftp: (base, bookmark, port) =>
    ({ ...base, port: port || 22, key: bookmark['Private Key File'] || undefined }) as Entry,
  s3: (base, _bookmark, port) => ({
    ...base,
    type: 's3',
    url: `https://${base.host}${port && port !== 443 ? ':' + port : ''}`,
  }),
  dav: webdav,
  davs: webdav,
  azure: (base, bookmark) => ({ ...base, type: 'azure', user: bookmark.Username || base.host.split('.')[0] }),
  dropbox: base => ({ ...base, type: 'dropbox', user: '' }),
  onedrive: base => ({ ...base, type: 'onedrive', user: '' }),
  googledrive: base => ({ ...base, type: 'gdrive', user: '' }),
}

export function parseDuck(xml: string): Entry | null {
  const bookmark = bookmarkOf(xml)
  const read = Object.hasOwn(READERS, bookmark.Protocol ?? '') ? READERS[bookmark.Protocol as string] : undefined
  if (!bookmark.Hostname || !read) return null
  const base: Base = {
    name: bookmark.Nickname || bookmark.Hostname,
    host: bookmark.Hostname,
    user: bookmark.Username || '',
    pw: 'external',
  }
  return read(base, bookmark, Number(bookmark.Port) || undefined)
}

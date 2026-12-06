// WinSCP: WinSCP.ini or the registry (same keys). FSProtocol: 0 SCP, 1 SFTP (SCP fallback), 2 SFTP, 5 FTP, 6 WebDAV,
// 7 S3. Ftps: 0 none, 1 implicit, 2/3 explicit.
import { winscpIsMaster, winscpPassword } from '../client-secrets'
import { checkSize, decodeText, httpsUrl, ini, joinGroup, type Draft, type Entry } from './common'

const FTPS: Record<string, string> = { 1: 'implicit', 2: 'explicit', 3: 'explicit' }

/** the type and connection fields of a session; null for a protocol Cyberdog does not open */
function typeOf(values: Record<string, string>, host: string, port: number | undefined): Draft | null {
  const protocol = values.fsprotocol || '2'
  if (['0', '1', '2'].includes(protocol))
    return { type: 'ssh', port: port || 22, key: decodeText(values.publickeyfile || '') || undefined }
  if (protocol === '5') {
    const security = FTPS[values.ftps || '0'] || 'none'
    return { type: 'ftp', security, port: port || (security === 'implicit' ? 990 : 21) }
  }
  return httpTypeOf(protocol, values, host, port)
}

/** WebDAV (secure with FTPS set or on port 443) and S3 */
function httpTypeOf(
  protocol: string,
  values: Record<string, string>,
  host: string,
  port: number | undefined,
): Draft | null {
  if (protocol === '6')
    return { type: 'webdav', url: httpsUrl(host, port, (values.ftps || '0') !== '0' || port === 443) }
  if (protocol !== '7') return null
  return { type: 's3', url: httpsUrl(host, port), region: decodeText(values.s3defaultregion || '') || undefined }
}

/** the password: plain, or obfuscated with the user and host (unless a master password protects them all) */
function passwordOf(values: Record<string, string>, user: string, host: string, master: boolean): Partial<Entry> {
  if (values.passwordplain) return { pass: decodeText(values.passwordplain), pw: 'ok' }
  if (!values.password) return { pw: 'none' }
  if (winscpIsMaster(values.password) || master) return { pw: 'locked' }
  const pass = winscpPassword(values.password, user, host)
  return pass ? { pw: 'ok', pass } : { pw: 'locked' }
}

export function winscp(text: string): Entry[] {
  checkSize(text)
  const all = ini(text)
  const security = all.find(section => /^Configuration\\Security$/i.test(section.name))?.values ?? {}
  const sessions = all
    .filter(section => /^Sessions\\/i.test(section.name))
    .map(section => ({ name: decodeText(section.name.replace(/^Sessions\\/i, '')), values: section.values }))
  const defaults = sessions.find(session => session.name === 'Default Settings')?.values ?? {}
  return sessions
    .filter(session => session.name !== 'Default Settings')
    .flatMap(session => {
      const values = { ...defaults, ...session.values }
      const parts = session.name.split('/')
      const name = parts.pop() as string
      const host = decodeText(values.hostname || '')
      const user = decodeText(values.username || '')
      const typed = host ? typeOf(values, host, Number(values.portnumber) || undefined) : null
      if (!typed) return []
      const password = passwordOf(values, user, host, security.usemasterpassword === '1')
      return [{ ...typed, name, group: joinGroup(parts), host, user, ...password } as Entry]
    })
}

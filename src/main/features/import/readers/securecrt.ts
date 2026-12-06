// SecureCRT: one .ini per session under Config/Sessions; the sub-folders are groups. "Password V2" values need the
// configuration passphrase when one is set.
import { securecrtPassword } from '../client-secrets'
import { checkSize, joinGroup, type Draft, type Entry } from './common'

export interface SessionFile {
  /** the path under Sessions: Prod/web.example.com.ini */
  rel: string
  text: string
}

type Values = Record<string, string | number>

/** S:"name"=text, D:"name"=hex number (B and Z hold binary and lists) */
function valuesOf(text: string): Values {
  const values = Object.create(null) as Values
  for (const line of String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    const found = line.match(/^([SDBZ]):"([^"]+)"=(.*)$/)
    if (found)
      values[(found[2] as string).toLowerCase()] =
        found[1] === 'D' ? parseInt(found[3] as string, 16) : (found[3] as string).trim()
  }
  return values
}

function typeOf(values: Values): Draft | null {
  const protocol = String(values['protocol name'] || 'SSH2').toUpperCase()
  if (/^SSH[12]$|^SFTP$/.test(protocol))
    return { type: 'ssh', port: Number(values['[ssh2] port'] || values.port || 22) }
  if (!/^FTP/.test(protocol)) return null
  const security = /SSL|TLS/.test(protocol) ? 'explicit' : 'none'
  return { type: 'ftp', security, port: Number(values.port || values['[ftp] port'] || 21) }
}

function passwordOf(values: Values, master: string): Pick<Entry, 'pass' | 'pw'> {
  const v2 = values['password v2']
  if (!v2) return { pw: values.password ? 'legacy' : 'none' }
  const pass = securecrtPassword(v2, master)
  if (pass !== null) return { pass, pw: 'ok' }
  return { pw: master ? 'wrong' : 'master' }
}

function entryOf(file: SessionFile, master: string): Entry | null {
  checkSize(file.text)
  const parts = file.rel.split(/[\\/]/)
  const base = parts.at(-1) ?? ''
  if (!/\.ini$/i.test(base) || /^(__FolderData__|Default)\.ini$/i.test(base)) return null
  const values = valuesOf(file.text)
  const typed = values.hostname ? typeOf(values) : null
  if (!typed) return null
  const name = base.replace(/\.ini$/i, '')
  const user = String(values.username || '')
  const where = { name, group: joinGroup(parts.slice(0, -1)), host: String(values.hostname), user }
  return { ...typed, ...where, ...passwordOf(values, master) }
}

export function securecrt(files: SessionFile[], { master = '' }: { master?: string } = {}): Entry[] {
  return files.map(file => entryOf(file, master)).filter(entry => entry !== null)
}

// MobaXterm: MobaXterm.ini, sections [Bookmarks] / [Bookmarks_N]. A session line reads
// "#<type>#<icon>%host%port%user%..." with type 109 SSH, 140 SFTP, 130 FTP. Passwords: [Passwords]
// "ssh22:user@host=<base64>", readable only with the master password.
import { mobaxtermPassword } from '../client-secrets'
import { checkSize, ini, joinGroup, type Entry } from './common'

const TYPES: Record<string, string> = { 109: 'ssh', 140: 'ssh', 130: 'ftp' }

function passwordOf(raw: string | undefined, master: string | undefined): Pick<Entry, 'pass' | 'pw'> {
  if (!raw) return { pw: 'none' }
  if (!master) return { pw: 'master' }
  const pass = mobaxtermPassword(raw, master)
  return pass ? { pass, pw: 'ok' } : { pw: 'wrong' }
}

/** a bookmark line; null for the folder settings or a session type Cyberdog does not open */
function sessionOf(name: string, value: string, group: string | undefined): Omit<Entry, 'pw'> | null {
  const found = /^#(\d+)#\d*%(.*)$/.exec(value)
  if (!found || /^(SubRep|ImgNum)$/i.test(name)) return null
  const [host, port, user = ''] = (found[2] as string).split('%')
  const type = TYPES[found[1] as string]
  if (!type || !host) return null
  if (type === 'ftp') return { name, group, type, host, port: Number(port) || 21, user, security: 'none' }
  return { name, group, type, host, port: Number(port) || 22, user }
}

export function mobaxterm(text: string, { master }: { master?: string } = {}): Entry[] {
  checkSize(text)
  const all = ini(text)
  const stored = new Map<string, string>()
  for (const section of all.filter(found => /^Passwords$/i.test(found.name)))
    for (const [key, value] of section.order) stored.set(key.toLowerCase(), value)
  const entries: Entry[] = []
  for (const section of all.filter(found => /^Bookmarks(_\d+)?$/i.test(found.name))) {
    const group = joinGroup(String(section.values.subrep || '').split('\\'))
    for (const [name, value] of section.order) {
      const session = sessionOf(name, value, group)
      if (!session) continue
      const scheme = session.type === 'ftp' ? 'ftp' : 'ssh'
      const raw =
        stored.get(`${scheme}${session.port}:${session.user}@${session.host}`.toLowerCase()) ??
        stored.get(`${session.user}@${session.host}`.toLowerCase())
      entries.push({ ...session, ...passwordOf(raw, master) })
    }
  }
  return entries
}

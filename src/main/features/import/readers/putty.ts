// PuTTY: the registry (Windows) or ~/.putty/sessions (Linux, macOS), with the same keys. SSH sessions only.
import { checkSize, decodeText, ini, type Entry } from './common'

/** user@host in the host field */
function splitHost(hostname: string, username: string): { host: string; user: string } {
  const at = hostname.lastIndexOf('@')
  if (at < 0) return { host: hostname, user: username }
  return { host: hostname.slice(at + 1), user: username || hostname.slice(0, at) }
}

export function putty(text: string): Entry[] {
  checkSize(text)
  return ini(text)
    .filter(section => /^Sessions\\/i.test(section.name))
    .flatMap(section => {
      const name = decodeText(section.name.replace(/^Sessions\\/i, ''))
      const values = section.values
      if (name === 'Default Settings' || (values.protocol && values.protocol !== 'ssh')) return []
      const { host, user } = splitHost(values.hostname || '', values.username || '')
      if (!host) return []
      const port = Number(values.portnumber) || 22
      return [{ name, type: 'ssh', host, port, user, key: values.publickeyfile || undefined, pw: 'none' } as Entry]
    })
}

/** one file per session in ~/.putty/sessions -> the same INI text as the registry */
export const puttyFiles = (files: Array<{ name: string; text: string }>): string =>
  files.map(file => `[Sessions\\${file.name}]\n${file.text}`).join('\n')

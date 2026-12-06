// WebSSH (macOS, iOS): the rows { key, attribute, value } of the NSFValues table of webssh.db. Connection objects carry
// objectType "connection"; their roles say SSH and/or SFTP. The password is stored as is.
import { joinGroup, passwordState, type Entry } from './common'

export interface WebsshRow {
  key: string
  attribute: string
  value: unknown
}

type WebsshObject = Record<string, unknown>

function objectsOf(rows: WebsshRow[]): WebsshObject[] {
  const objects = new Map<string, WebsshObject>()
  for (const row of rows) {
    if (!objects.has(row.key)) objects.set(row.key, {})
    ;(objects.get(row.key) as WebsshObject)[row.attribute] = row.value
  }
  return [...objects.values()]
}

/** a server connection, not deleted, that opens SSH or SFTP */
function isServer(object: WebsshObject): boolean {
  if (object.objectType !== 'connection' || (object.type && object.type !== 'SERVER')) return false
  if (Number(object.objectIsDeleted) || !object.host) return false
  return !object.roles || /SSH|SFTP/i.test(String(object.roles))
}

export function webssh(rows: WebsshRow[]): Entry[] {
  return objectsOf(rows)
    .filter(isServer)
    .map(object => {
      const password = object['authentication.password']
      const pass = typeof password === 'string' ? password : ''
      return {
        ...{ name: String(object.name || object.host), group: joinGroup([object.groupName]), type: 'ssh' },
        ...{
          host: String(object.host),
          port: Number(object.port) || 22,
          user: String(object['authentication.user'] || ''),
        },
        ...(pass ? { pass } : {}),
        pw: passwordState(pass),
      }
    })
}

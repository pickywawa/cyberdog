// Logins typed in the database panel, kept per server and instance in the configuration folder, the passwords
// encrypted like the server passwords.
import fs from 'node:fs'
import path from 'node:path'
import type { DbLogin } from '@shared/ops/types'
import { decryptOrEmpty, encryptSecret } from '../../core/secrets'

interface SavedLogin {
  user: string
  database?: string
  pass?: string
}

type LoginFile = Record<string, Record<string, SavedLogin>>

const MAX_FIELD = 128
const MAX_INSTANCE_ID = 200

export interface ResolvedLogin {
  user: string
  database: string
  pass: string
}

export class DbLogins {
  constructor(
    private readonly root: () => string,
    private readonly keychainMessage: () => string,
  ) {}

  private get file(): string {
    return path.join(this.root(), 'db-logins.json')
  }

  private read(): LoginFile {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as LoginFile
    } catch {
      return {}
    }
  }

  get(serverId: string, instanceId: string): ResolvedLogin | null {
    const saved = this.read()[serverId]?.[instanceId]
    if (!saved) return null
    return { user: saved.user, database: saved.database || '', pass: decryptOrEmpty(saved.pass) }
  }

  /** Saves a login (null forgets it); keepPass keeps the saved password of the same user. */
  set(serverId: string, instanceId: unknown, login: DbLogin | null): void {
    if (typeof instanceId !== 'string' || instanceId.length > MAX_INSTANCE_ID) throw new Error('invalid instance')
    const all = this.read()
    const mine = new Map(Object.entries(all[serverId] ?? {}))
    if (login) mine.set(instanceId, this.entry(login, mine.get(instanceId)))
    else mine.delete(instanceId)
    const servers = new Map(Object.entries(all))
    if (mine.size) servers.set(serverId, Object.fromEntries(mine))
    else servers.delete(serverId)
    fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(servers), null, 2), { mode: 0o600 })
  }

  private entry(login: DbLogin, previous: SavedLogin | undefined): SavedLogin {
    const user = String(login.user || '').trim()
    const database = String(login.database || '').trim()
    if (!user || user.length > MAX_FIELD || database.length > MAX_FIELD || /[\0\r\n]/.test(user + database))
      throw new Error('invalid login')
    let pass = ''
    if (login.pass) pass = encryptSecret(String(login.pass), this.keychainMessage())
    else if (login.keepPass && previous?.user === user) pass = previous.pass ?? ''
    return { user, database, pass }
  }
}

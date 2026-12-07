// Ownership and permissions of a file: the users of the server (from /etc/passwd) and the change of owner and mode.
import type { SystemUser } from '@shared/files/types'
import { call } from '../../core/shell'

export const validMode = (value: unknown): value is string => typeof value === 'string' && /^[0-7]{3,4}$/.test(value)
export const validUid = (uid: unknown): uid is number =>
  Number.isSafeInteger(uid) && (uid as number) >= 0 && (uid as number) < 0xffffffff

/** the users of a passwd file, each uid once, by name */
export function parseUsers(text: string): SystemUser[] {
  const users = new Map<number, SystemUser>()
  for (const line of text.split('\n')) {
    const [name, , rawUid] = line.split(':')
    const uid = Number(rawUid)
    if (name && /^\d+$/.test(rawUid || '') && validUid(uid) && !users.has(uid)) users.set(uid, { name, uid })
  }
  return [...users.values()].sort((a, b) => a.name.localeCompare(b.name))
}

interface Stats {
  uid: number
  gid: number
  mode: number
}

export type AttributeError = Error & { ownerChanged?: boolean }

/** gives the file to `uid` and sets its mode (only what changed is written) */
export async function applyAttributes(sftp: object, file: string, { uid, mode }: { uid: unknown; mode: unknown }) {
  if (!validMode(mode) || !validUid(uid)) throw new Error('Invalid ownership or permissions')
  const before = await call<Stats>(sftp, 'stat', file)
  const ownerChanged = uid !== before.uid
  if (ownerChanged) await call(sftp, 'chown', file, uid, before.gid)
  // chown can clear setuid/setgid: the requested mode is applied afterwards, special bits included
  try {
    if (ownerChanged || parseInt(mode, 8) !== (before.mode & 0o7777)) await call(sftp, 'chmod', file, parseInt(mode, 8))
  } catch (error) {
    if (ownerChanged) (error as AttributeError).ownerChanged = true
    throw error
  }
}

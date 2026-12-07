// What comes into the account: the sign-in form, and what was cached on disk.
import type { Catalog, CloudServer } from './cloud-types'

export const EMPTY_CATALOG = (): Catalog => ({ teams: [], servers: [], invitations: [] })

/** a sign-in or sign-up form, checked */
export function credentialsOf(value: unknown): { email: string; password: string } {
  const v = (value ?? {}) as { email?: unknown; password?: unknown }
  const email = String(v.email || '')
    .trim()
    .toLowerCase()
  const password = String(v.password || '')
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new Error('invalid_email')
  if (password.length < 8 || password.length > 256) throw new Error('weak_password')
  return { email, password }
}

/** the server names cached for the next start (shown while the list loads) */
export function cachedPreview(cached: unknown, owner: string | null): CloudServer[] {
  const c = cached as { owner?: unknown; servers?: unknown } | null
  if (!owner || c?.owner !== owner || !Array.isArray(c.servers)) return []
  return (c.servers as Record<string, unknown>[])
    .filter(s => typeof s.id === 'string' && typeof s.name === 'string' && typeof s.teamId === 'string')
    .map(({ id, name, teamId }) => ({ id, name, teamId }) as CloudServer)
}

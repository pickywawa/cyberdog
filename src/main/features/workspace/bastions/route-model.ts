// SSH routes through bastions, as data: a server's network access, the chain of bastions it goes through, and the
// identity its host keys are trusted for. The caller supplies only authorized server records.

/** how a server is reached */
export type NetworkAccess = { version: 1; mode: 'direct' } | { version: 1; mode: 'bastion'; bastionId: string }

/** a server as routes see it */
export interface RouteServer {
  id?: string
  name?: string
  host: string
  port: number | string
  user: string
  teamId?: string | null
  vaultId?: string
  networkAccess?: unknown
  [field: string]: unknown
}

/** A bastion may itself go through a bastion: up to MAX_HOPS servers between this device and the target. */
export const MAX_HOPS = 4

const fail = (code: string): never => {
  throw new Error(code)
}
const DIRECT: NetworkAccess = { version: 1, mode: 'direct' }
const onlyKeys = (value: object, keys: string[]): boolean => Object.keys(value).every(k => keys.includes(k))

/** A server's network access, checked: direct when absent. */
export function access(value: unknown): NetworkAccess {
  if (value == null) return { ...DIRECT }
  if (typeof value !== 'object' || Array.isArray(value)) return fail('bastion.invalid_route')
  const v = value as Record<string, unknown>
  if (v.version !== 1) return fail('bastion.invalid_route')
  if (v.mode === 'direct' && onlyKeys(v, ['version', 'mode'])) return { ...DIRECT }
  const id = v.bastionId
  const valid = v.mode === 'bastion' && typeof id === 'string' && !!id && id.length <= 128
  if (!valid || !onlyKeys(v, ['version', 'mode', 'bastionId'])) return fail('bastion.invalid_route')
  return { version: 1, mode: 'bastion', bastionId: id }
}

/** the id of the bastion a server goes through, if any */
export const bastionOf = (value: unknown): string | undefined => {
  const route = access(value)
  return route.mode === 'bastion' ? route.bastionId : undefined
}

const validHost = (host: unknown): boolean =>
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  typeof host === 'string' && !!host.trim() && host.length <= 255 && !/[\s\x00-\x1f\x7f/@]/.test(host)
const validPort = (port: unknown): boolean =>
  Number.isInteger(+String(port)) && +String(port) >= 1 && +String(port) <= 65535
const validUser = (user: unknown): boolean =>
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  typeof user === 'string' && !!user.trim() && user.length <= 128 && !/[\x00-\x1f\x7f]/.test(user)

/** a server that can be dialled: a host, a port and a user */
export function endpoint<T extends RouteServer>(s: T | null | undefined): T {
  if (!s || !validHost(s.host) || !validPort(s.port) || !validUser(s.user)) return fail('bastion.invalid_server')
  return s
}

/** The bastions of a route, from the one this device dials first to the one next to the target. */
export function chain<T extends RouteServer>(target: T, servers: T[]): T[] {
  endpoint(target)
  const hops: T[] = []
  const seen = new Set([target.id])
  let current = target
  for (;;) {
    const route = access(current.networkAccess)
    if (route.mode === 'direct') return hops
    const b = servers.find(s => s.id === route.bastionId)
    if (!b || (b.id === target.id && current === target)) fail('bastion.missing')
    const bastion = b as T
    if (seen.has(bastion.id)) fail('bastion.loop')
    if ((bastion.teamId || '') !== (target.teamId || '')) fail('bastion.scope')
    seen.add(bastion.id)
    hops.unshift(endpoint(bastion))
    current = bastion
    if (hops.length > MAX_HOPS) fail('bastion.too_many_hops')
  }
}

/**
 * -> the bastion next to the target, null for a direct route. Shared (team) routes are resolved by the cloud,
 * one hop only.
 */
export function validate<T extends RouteServer>(target: T, servers: T[]): T | null {
  const hops = chain(target, servers)
  const last = hops[hops.length - 1]
  if (!last) return null
  const isBastion = !!target.id && servers.some(s => s.id !== target.id && bastionOf(s.networkAccess) === target.id)
  if (target.teamId && (hops.length > 1 || isBastion)) fail('bastion.chain')
  return last
}

export const identity = (s: RouteServer): string =>
  JSON.stringify([s.id || '', s.teamId || '', s.host, +s.port, s.user, access(s.networkAccess)])

/** Host keys are trusted per position in the route: the first hop alone, every later server with the one before it. */
export const trustKey = (role: 'bastion' | 'target', record: RouteServer, previous: RouteServer | null): string =>
  JSON.stringify([role, identity(record), previous ? identity(previous) : ''])

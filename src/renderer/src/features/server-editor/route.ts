// The bastions in front of a server (jump hosts), from the first one dialed.
import type { PublicServer } from '@shared/servers/types'

export const MAX_HOPS = 4

type Routed = Pick<PublicServer, 'id' | 'networkAccess'>

const bastionOf = (server: Routed): string | undefined =>
  server.networkAccess?.mode === 'bastion' ? String(server.networkAccess.bastionId ?? '') : undefined

/** The bastions of the route, the first one dialed first; null when the route is broken, loops or is too long. */
export function routeChain<T extends Routed>(server: T, servers: readonly T[]): T[] | null {
  const out: T[] = []
  const seen = new Set([server.id])
  let current: T = server
  for (let bastionId = bastionOf(current); bastionId !== undefined; bastionId = bastionOf(current)) {
    const bastion = servers.find(s => s.id === bastionId)
    if (!bastion || seen.has(bastion.id)) return null
    seen.add(bastion.id)
    out.unshift(bastion)
    current = bastion
    if (out.length > MAX_HOPS) return null
  }
  return out
}

/** Can `candidate` be the bastion of `server`? In a team, only a direct server; locally, a route with room left. */
export function canBeBastion<T extends Routed>(
  candidate: T,
  server: { id?: string },
  servers: readonly T[],
  shared: boolean,
): boolean {
  if (shared) return candidate.networkAccess?.mode !== 'bastion'
  const before = routeChain(candidate, servers)
  return !!before && before.length < MAX_HOPS && !before.some(b => b.id === server.id)
}

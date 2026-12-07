// Bastions in exported and imported configuration bundles: an exported server brings the bastions it goes through,
// an imported one points to the bastions imported with it.
import { access, chain, validate, type RouteServer } from './route-model'

export interface BundleData {
  servers: RouteServer[]
  [list: string]: unknown
}

export interface ConfigHooks {
  prepareExport(data: BundleData): BundleData
  bundleOptions(data: BundleData): {
    version: number
    features: string[]
    transformItem: (kind: string, item: object, raw: RouteServer) => object
  }
  readBundleOptions(): { versions: number[]; features: string[] }
  finalizeImport(out: BundleData, incoming: BundleData, ids: Map<string, string>, current: BundleData): void
}

const routed = (s: RouteServer): boolean => access(s.networkAccess).mode === 'bastion'

/** the bastions of a server, which must all be local */
function bastionsOf(s: RouteServer, local: RouteServer[]): RouteServer[] {
  try {
    return chain(s, local)
  } catch {
    throw new Error('bastion.export_dependency')
  }
}

/** an imported server goes through the copy of its bastion */
function remap(destination: RouteServer | undefined, bastionId: string | undefined, current: BundleData): void {
  if (!destination || !bastionId) throw new Error('bastion.export_dependency')
  const networkAccess = { version: 1, mode: 'bastion', bastionId }
  const old = current.servers.find(s => s.id === destination.id)
  if (old && JSON.stringify(access(old.networkAccess)) !== JSON.stringify(networkAccess))
    throw new Error('bastion.import_conflict')
  destination.networkAccess = networkAccess
}

export function createConfigHooks(
  localServers: () => RouteServer[],
  pins: () => RouteServer[] = () => [],
): ConfigHooks {
  return {
    prepareExport(data) {
      const servers = [...data.servers]
      for (const s of data.servers.filter(routed)) {
        for (const b of bastionsOf(s, localServers())) if (!servers.some(v => v.id === b.id)) servers.push(b)
      }
      for (const s of servers) validate(s, servers)
      return { ...data, servers }
    },
    bundleOptions(data) {
      const isRouted = data.servers.some(routed)
      return {
        version: isRouted ? 2 : 1,
        features: isRouted ? ['ssh-bastion'] : [],
        transformItem: (kind, item, raw) =>
          kind === 'servers' && raw.networkAccess ? { ...item, networkAccess: access(raw.networkAccess) } : item,
      }
    },
    readBundleOptions: () => ({ versions: [1, 2], features: ['ssh-bastion'] }),
    finalizeImport(out, incoming, ids, current) {
      for (const source of incoming.servers) {
        const route = access(source.networkAccess)
        if (route.mode === 'direct') continue
        const destination = out.servers.find(s => s.id === ids.get(source.id ?? ''))
        remap(destination, ids.get(route.bastionId), current)
      }
      for (const s of out.servers) validate(s, [...out.servers, ...pins()])
    },
  }
}

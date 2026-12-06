// Exporting part of the configuration and merging an imported one: the actions and saved paths of a server follow
// it (by its ID in the bundle, or by its host, port and user here); what already exists is not added twice.
import crypto from 'node:crypto'
import { storageFields } from '../../../shared/servers/server-type'
import { serverOptions } from '../servers/server-options'
import {
  asBundle,
  emptyBundle,
  pick,
  REF,
  TYPES,
  type Bundle,
  type ConfigKind,
  type Item,
  type Lists,
} from './config-bundle'

export { readBundle, TYPES, writeBundle } from './config-bundle'
export type { Bundle, ConfigKind, Item, Lists } from './config-bundle'

/** the ids checked in the export dialog, by kind */
export type Selection = Partial<Record<ConfigKind, string[]>>
/** what the import calls once merged (the routes of the bastions) */
export type Finalize = (out: Bundle, incoming: Bundle, serverIds: Map<string, string>, current: Bundle) => void

export interface MergeResult {
  data: Bundle
  added: Record<ConfigKind, number>
  skipped: number
}

/** the identity of a server: host, port, user (and bucket for a storage) */
export const endpoint = (server: Item): string =>
  JSON.stringify([
    typeof server.host === 'string' ? server.host.trim().toLowerCase() : server.host,
    Number(server.port) || 22,
    server.user || '',
    ...(server.type && server.type !== 'ssh' ? [server.type, server.bucket || ''] : []),
  ])

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0

/** checking a server in the export adds the actions made for it */
export function withServerItems(lists: Lists, selected: Selection): Selection {
  const data = asBundle(lists)
  const servers = new Set(selected.servers ?? [])
  const own = data.actions.filter(action => action.serverId && servers.has(action.serverId as string))
  return {
    ...selected,
    actions: [...new Set([...(selected.actions ?? []), ...own.map(action => action.id as string)])],
  }
}

/** the items checked; throws when the selection is not one list of ids per kind */
export function select(lists: Lists, selected: unknown): Bundle {
  const data = asBundle(lists)
  const out = emptyBundle()
  for (const kind of TYPES) {
    const ids = (selected as Selection | null)?.[kind]
    if (!Array.isArray(ids)) throw new Error('Invalid configuration selection')
    const wanted = new Set(ids)
    out[kind] = data[kind].filter(item => wanted.has(item.id as string))
  }
  return out
}

/** actions and paths carry the identity of their server, so that an import can find it among its own */
export function portable(lists: Lists): Bundle {
  const data = asBundle(lists)
  const withServer = (item: Item): Item => {
    const server = item.serverId ? data.servers.find(found => found.id === item.serverId) : undefined
    return server ? { ...item, server: pick(server, REF) } : item
  }
  return { ...data, paths: data.paths.map(withServer), actions: data.actions.map(withServer) }
}

/** saved paths linked again to their server, by ID or by identity */
export function linkPaths<T extends object>(paths: T[], servers: readonly object[]): T[] {
  const known = servers as Item[]
  return paths.map(path => {
    const item = path as Item
    if (!item.serverId) return path
    const identity = item.server as Item | undefined
    const byIdentity = () => (identity ? known.find(server => endpoint(server) === endpoint(identity)) : undefined)
    const server = known.find(found => found.id === item.serverId) ?? byIdentity()
    return server ? ({ ...item, serverId: server.id, server: pick(server, REF) } as T) : path
  })
}

const validPort = (port: unknown): boolean =>
  port == null || (Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535)

const isPath = (value: unknown): value is string =>
  typeof value === 'string' && (value.startsWith('/') || value === '~' || value.startsWith('~/'))

/** an imported server that is not here yet: its checked fields, never a secret */
function newServer(source: Item, group: string | undefined): Item {
  return {
    ...serverOptions(source),
    ...(['password', 'key'].includes(source.authMode as string) ? { authMode: source.authMode } : {}),
    ...{ id: crypto.randomUUID(), name: String(source.name || source.host), host: (source.host as string).trim() },
    ...{ port: Number(source.port) || 22, user: String(source.user || ''), favorite: !!source.favorite },
    ...(typeof source.key === 'string' ? { key: source.key } : {}),
    ...(group ? { group } : {}),
    ...storageFields(source),
  }
}

/** one import: the configuration being built, and the ids of the bundle mapped to those here */
class Merge {
  readonly out: Bundle
  readonly added: Record<ConfigKind, number> = { groups: 0, servers: 0, actions: 0, paths: 0 }
  readonly serverIds = new Map<string, string>()
  skipped = 0
  private readonly groupIds = new Map<string, string>()

  constructor(
    current: Bundle,
    private readonly incoming: Bundle,
  ) {
    this.out = {
      ...emptyBundle(),
      ...Object.fromEntries(TYPES.map(kind => [kind, current[kind].map(x => ({ ...x }))])),
    }
  }

  /** the group of that name here, made when there is none */
  group(source: Item): string {
    if (!isText(source.name)) throw new Error('Invalid group')
    const name = source.name.trim()
    let existing = this.out.groups.find(group => (group.name as string).toLowerCase() === name.toLowerCase())
    if (!existing) {
      existing = { id: crypto.randomUUID(), name, favorite: !!source.favorite, collapsed: !!source.collapsed }
      this.out.groups.push(existing)
      this.added.groups++
    }
    if (source.id) this.groupIds.set(source.id as string, existing.id as string)
    return existing.id as string
  }

  server(source: Item): void {
    if (!isText(source.host) || !validPort(source.port)) throw new Error('Invalid server')
    const group = this.groupOfServer(source)
    let existing = this.out.servers.find(server => endpoint(server) === endpoint(source))
    if (!existing) {
      existing = newServer(source, group)
      this.out.servers.push(existing)
      this.added.servers++
    }
    if (group && !existing.group) existing.group = group
    if (source.id) this.serverIds.set(source.id as string, existing.id as string)
  }

  action(source: Item): void {
    if (!isText(source.name) || !isText(source.script) || source.script.length > 60000)
      throw new Error('Invalid action')
    const serverId = this.serverOf(source)
    if (serverId === null) return
    const [name, script] = [source.name.trim(), source.script]
    const same = (action: Item) => action.name === name && action.script === script && sameServer(action, serverId)
    if (this.out.actions.some(same)) return
    this.out.actions.push({ id: crypto.randomUUID(), name, script, ...(serverId ? { serverId } : {}) })
    this.added.actions++
  }

  path(source: Item): void {
    if (!isPath(source.path)) throw new Error('Invalid saved path')
    const serverId = this.serverOf(source)
    if (serverId === null) return
    const [name, path] = [String(source.name || ''), source.path]
    if (this.out.paths.some(saved => saved.path === path && sameServer(saved, serverId) && saved.name === name)) return
    this.out.paths.push({ id: crypto.randomUUID(), name, path, ...(serverId ? { serverId } : {}) })
    this.added.paths++
  }

  /** older ZIPs stored the group's name instead of its ID */
  private groupOfServer(source: Item): string | undefined {
    const known = this.groupIds.get(source.group as string)
    if (known || !isText(source.group) || source.id) return known
    return this.incoming.groups.some(group => group.id === source.group)
      ? undefined
      : this.group({ name: source.group })
  }

  /** the server here of an action or a path made for one; null when it is not here (the item is skipped) */
  private serverOf(source: Item): string | undefined | null {
    if (!source.serverId) return undefined
    const byIdentity = () =>
      source.server ? this.out.servers.find(s => endpoint(s) === endpoint(source.server as Item))?.id : undefined
    const found = (this.serverIds.get(source.serverId as string) || byIdentity()) as string | undefined
    if (!found) this.skipped++
    return found ?? null
  }
}

const sameServer = (item: Item, serverId: string | undefined): boolean => (item.serverId || '') === (serverId || '')

/** the configuration with the bundle added; the routes of bastions need the edition's finalize */
export function merge(lists: Lists, incoming: Bundle, finalize?: Finalize): MergeResult {
  const current = asBundle(lists)
  const routed = incoming.servers.some(server => {
    const access = server.networkAccess as { mode?: string } | undefined
    return access && access.mode !== 'direct'
  })
  if (!finalize && routed) throw new Error('Unsupported connection configuration; refusing to discard routing metadata')
  const merging = new Merge(current, incoming)
  for (const group of incoming.groups) merging.group(group)
  for (const server of incoming.servers) merging.server(server)
  for (const action of incoming.actions) merging.action(action)
  for (const path of incoming.paths) merging.path(path)
  finalize?.(merging.out, incoming, merging.serverIds, current)
  return { data: merging.out, added: merging.added, skipped: merging.skipped }
}

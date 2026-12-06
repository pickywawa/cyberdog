// The rows of the sidebar: favorites first (groups, then servers), then the groups, then the servers without a
// group; then each team's servers and the servers pinned from vaults. A search filters live and opens the groups.
import type { Group, PublicServer } from '@shared/servers/types'

/** A location of shared servers: the personal space or a team. */
export interface ServerScope {
  id: string
  name: string
}

export type ServerListRow =
  | { kind: 'label'; key: string; text: string; style: 'favorites' | 'plain' | 'team'; dropToNoGroup?: boolean }
  | { kind: 'vault'; key: string; text: string; provider?: string }
  | { kind: 'line'; key: string }
  | { kind: 'group'; key: string; group: Group; count: number; collapsed: boolean }
  | { kind: 'server'; key: string; server: PublicServer; inGroup: boolean }
  | { kind: 'no-match'; key: string }

export interface ServerListInput {
  servers: readonly PublicServer[]
  groups: readonly Group[]
  query: string
  scopes: readonly ServerScope[]
  /** the texts of the separators */
  labels: { favorites: string; noGroup: string; localList: string; pending: string }
}

const includes = (query: string, text: unknown): boolean =>
  String(text ?? '')
    .toLowerCase()
    .includes(query)

class ListBuilder {
  readonly rows: ServerListRow[] = []
  private readonly query: string

  constructor(private readonly input: ServerListInput) {
    this.query = input.query.trim().toLowerCase()
  }

  groupOf = (server: PublicServer): Group | undefined => this.input.groups.find(g => g.id === server.group)

  serverMatches = (server: PublicServer): boolean => {
    if (!this.query) return true
    const fields = [server.name, server.host, server.user, server.vaultName, server.website, server.downloadDir]
    return [...fields, ...(server.tags ?? []), this.groupOf(server)?.name].some(text => includes(this.query, text))
  }

  groupMatches = (group: Group): boolean => !!this.query && includes(this.query, group.name)

  push(row: ServerListRow): void {
    this.rows.push(row)
  }

  server(server: PublicServer, inGroup = false): void {
    this.push({ kind: 'server', key: 's:' + server.id, server, inGroup })
  }

  /** a group and, unless it is folded (a search unfolds it), its servers */
  group(group: Group, members: PublicServer[]): void {
    const collapsed = !!group.collapsed && !this.query
    this.push({ kind: 'group', key: 'g:' + group.id, group, count: members.length, collapsed })
    if (!collapsed) members.forEach(server => this.server(server, true))
  }

  members(group: Group, servers: readonly PublicServer[]): PublicServer[] {
    const inGroup = servers.filter(server => server.group === group.id)
    return this.groupMatches(group) ? inGroup : inGroup.filter(this.serverMatches)
  }

  get searching(): boolean {
    return !!this.query
  }
}

function addLocalServers(list: ListBuilder, input: ServerListInput): void {
  const local = input.servers.filter(s => !s.teamId && !s.vaultId)
  const localGroups = input.groups.filter(g => !g.teamId)
  const shown = (g: Group) => !list.searching || list.groupMatches(g) || list.members(g, local).length > 0
  // the favorite servers of a group that is not a favorite go up into Favorites: not repeated in their group
  const addGroup = (g: Group) =>
    list.group(
      g,
      list.members(g, local).filter(s => g.favorite || !s.favorite),
    )

  const favoriteGroups = localGroups.filter(g => g.favorite && shown(g))
  const favoriteServers = local.filter(s => s.favorite && !list.groupOf(s)?.favorite && list.serverMatches(s))
  const otherGroups = localGroups.filter(g => !g.favorite && shown(g))
  const loose = local.filter(s => !s.favorite && !list.groupOf(s) && list.serverMatches(s))

  if (favoriteGroups.length || favoriteServers.length) {
    list.push({ kind: 'label', key: 'favorites', text: input.labels.favorites, style: 'favorites' })
    favoriteGroups.forEach(addGroup)
    favoriteServers.forEach(s => list.server(s))
    if (otherGroups.length || loose.length) list.push({ kind: 'line', key: 'favorites-end' })
  }
  otherGroups.forEach(addGroup)
  if (!loose.length) return
  if (input.groups.length)
    list.push({ kind: 'label', key: 'no-group', text: input.labels.noGroup, style: 'plain', dropToNoGroup: true })
  loose.forEach(s => list.server(s))
}

function addSharedServers(list: ListBuilder, input: ServerListInput): void {
  const shared = input.servers.filter(s => s.teamId)
  for (const scope of input.scopes) {
    const scopeGroups = input.groups.filter(g => g.teamId === scope.id)
    const items = shared.filter(s => s.teamId === scope.id)
    if (!items.length && !scopeGroups.length) continue
    list.push({ kind: 'label', key: 'scope:' + scope.id, text: scope.name, style: 'team' })
    for (const group of scopeGroups) {
      const members = list.members(group, items)
      if (!list.searching || list.groupMatches(group) || members.length) list.group(group, members)
    }
    items.filter(s => !scopeGroups.some(g => g.id === s.group) && list.serverMatches(s)).forEach(s => list.server(s))
  }
  // servers of a team still loading (before the account's teams are known)
  const pending = shared.filter(s => s.loading && !input.scopes.some(scope => scope.id === s.teamId))
  const shownPending = pending.filter(list.serverMatches)
  if (!shownPending.length) return
  list.push({ kind: 'label', key: 'pending', text: input.labels.pending, style: 'team' })
  shownPending.forEach(s => list.server(s))
}

function addVaultServers(list: ListBuilder, input: ServerListInput): void {
  const vaultIds = new Set(input.servers.flatMap(s => (s.vaultId ? [s.vaultId] : [])))
  for (const vaultId of vaultIds) {
    const items = input.servers.filter(s => s.vaultId === vaultId && list.serverMatches(s))
    const [first] = items
    if (!first) continue
    list.push({ kind: 'vault', key: 'vault:' + vaultId, text: first.vaultName ?? '', provider: first.vaultProvider })
    items.forEach(s => list.server(s))
  }
}

export function buildServerList(input: ServerListInput): ServerListRow[] {
  const list = new ListBuilder(input)
  const hasLocal = input.servers.some(s => !s.teamId && !s.vaultId)
  if (hasLocal && input.servers.some(s => s.teamId))
    list.push({ kind: 'label', key: 'local', text: input.labels.localList, style: 'plain' })
  addLocalServers(list, input)
  addSharedServers(list, input)
  addVaultServers(list, input)
  if (list.searching && !list.rows.length) list.push({ kind: 'no-match', key: 'no-match' })
  return list.rows
}

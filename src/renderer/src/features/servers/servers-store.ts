// The servers and groups of the sidebar, as the main process keeps them.
import type { Group, PublicServer, ServerDraft } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { ref, shallowRef, type Ref } from 'vue'
import { api } from '../../services/api'

const byName = <T extends { name: string }>(a: T, b: T) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/** Moves `moved` to the place of `target` in the list of ids. */
export function moveBefore(ids: string[], moved: string, target: string): string[] {
  const out = ids.filter(id => id !== moved)
  out.splice(out.indexOf(target), 0, moved)
  return out
}

function serverOperations(servers: Ref<PublicServer[]>, groups: Ref<Group[]>) {
  const find = (id: string): PublicServer | undefined => servers.value.find(s => s.id === id)

  async function moveToGroup(server: PublicServer, groupId: string): Promise<void> {
    const target = groups.value.find(g => g.id === groupId)
    if (target && (target.teamId ?? '') !== (server.teamId ?? '')) return
    servers.value = await api.invoke('servers:update', server.id, { group: groupId })
  }

  return {
    find,
    moveToGroup,
    async save(draft: ServerDraft): Promise<PublicServer[]> {
      servers.value = await api.invoke('servers:save', draft)
      return servers.value
    },
    async remove(id: string): Promise<void> {
      servers.value = await api.invoke('servers:delete', id)
    },
    async setFavorite(server: PublicServer, favorite: boolean): Promise<void> {
      servers.value = await api.invoke('servers:update', server.id, { favorite })
    },
    /** A server dropped on another one takes its place, and joins its group. */
    async dropServerOn(movedId: string, target: PublicServer): Promise<void> {
      const moved = find(movedId)
      if (!moved || movedId === target.id || target.teamId || target.vaultId || moved.teamId) return
      servers.value = await api.invoke(
        'servers:reorder',
        moveBefore(
          servers.value.map(s => s.id),
          movedId,
          target.id,
        ),
      )
      if ((moved.group ?? '') !== (target.group ?? ''))
        servers.value = await api.invoke('servers:update', movedId, { group: target.group ?? '' })
    },
  }
}

function groupOperations(servers: Ref<PublicServer[]>, groups: Ref<Group[]>) {
  return {
    groupOf: (server: PublicServer): Group | undefined => groups.value.find(g => g.id === server.group),
    /** the groups of the same location (personal or a team) as the server */
    groupsBeside: (server: PublicServer): Group[] =>
      groups.value.filter(g => (g.teamId ?? '') === (server.teamId ?? '')),
    async saveGroup(draft: { id?: string; name: string; teamId?: string }): Promise<void> {
      groups.value = await api.invoke('groups:save', draft)
    },
    async setGroupFavorite(group: Group, favorite: boolean): Promise<void> {
      groups.value = await api.invoke('groups:update', group.id, { favorite })
    },
    async toggleGroup(group: Group): Promise<void> {
      groups.value = await api.invoke('groups:update', group.id, { collapsed: !group.collapsed })
    },
    async dropGroupOn(movedId: string, target: Group): Promise<void> {
      if (movedId === target.id) return
      groups.value = await api.invoke(
        'groups:reorder',
        moveBefore(
          groups.value.map(g => g.id),
          movedId,
          target.id,
        ),
      )
    },
    async removeGroup(group: Group): Promise<void> {
      const result = await api.invoke('groups:delete', group.id)
      groups.value = result.groups
      servers.value = result.servers
    },
  }
}

export const useServers = defineStore('servers', () => {
  const servers = shallowRef<PublicServer[]>([])
  const groups = shallowRef<Group[]>([])
  const query = ref('')
  const searching = ref(false)

  api.on('servers:changed', list => (servers.value = list))
  /** the groups of the personal space and the teams, changed from another computer */
  api.on('shared:changed', assets => {
    const shared = assets as { groups?: Group[] }
    if (shared.groups) groups.value = shared.groups
  })

  async function load(): Promise<void> {
    ;[servers.value, groups.value] = await Promise.all([api.invoke('servers:list'), api.invoke('groups:list')])
  }

  async function sortByName(): Promise<void> {
    if (groups.value.length)
      groups.value = await api.invoke(
        'groups:reorder',
        [...groups.value].sort(byName).map(g => g.id),
      )
    servers.value = await api.invoke(
      'servers:reorder',
      [...servers.value].sort(byName).map(s => s.id),
    )
  }

  return {
    servers,
    groups,
    query,
    searching,
    load,
    sortByName,
    ...serverOperations(servers, groups),
    ...groupOperations(servers, groups),
  }
})

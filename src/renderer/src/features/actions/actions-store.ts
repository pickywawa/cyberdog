// Quick actions: scripts saved for one server or for all of them.
import type { AssetDraft, QuickAction } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { api } from '../../services/api'

export const useQuickActions = defineStore('quick-actions', () => {
  const actions = shallowRef<QuickAction[]>([])

  async function load(): Promise<void> {
    actions.value = await api.invoke('actions:list')
  }

  /** the actions of the server, then those for every server */
  const forServer = (serverId: string): QuickAction[] => [
    ...actions.value.filter(action => action.serverId === serverId),
    ...actions.value.filter(action => !action.serverId),
  ]

  async function save(draft: AssetDraft & { script?: string; serverId?: string }): Promise<void> {
    actions.value = await api.invoke('actions:save', draft)
  }

  async function remove(id: string): Promise<void> {
    actions.value = await api.invoke('actions:delete', id)
  }

  return { actions, load, forServer, save, remove }
})

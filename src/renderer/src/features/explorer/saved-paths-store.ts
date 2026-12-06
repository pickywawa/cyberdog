// Folders saved for quick access; one without a server applies to every server.
import type { AssetDraft, SavedPath } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { api } from '../../services/api'

export const useSavedPaths = defineStore('saved-paths', () => {
  const paths = shallowRef<SavedPath[]>([])

  async function load(): Promise<void> {
    paths.value = await api.invoke('paths:list')
  }

  async function save(draft: AssetDraft & { path?: string; serverId?: string }): Promise<void> {
    paths.value = await api.invoke('paths:save', draft)
  }

  async function remove(id: string): Promise<void> {
    paths.value = await api.invoke('paths:delete', id)
  }

  return { paths, load, save, remove }
})

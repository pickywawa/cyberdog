// The state of the application's update, pushed by the main process (not in the Mac App Store edition).
import type { UpdateState } from '@shared/settings/types'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { api } from '../../services/api'
import { toastError } from '../../ui/toast'

export const useUpdate = defineStore('update', () => {
  const state = shallowRef<UpdateState>()
  const version = ref('')

  api.on('app:update', next => (state.value = next))

  async function load(): Promise<void> {
    version.value = await api.invoke('app:version')
    if (!api.mas) state.value = await api.invoke('app:update:status').catch(() => undefined)
  }

  /** with "install updates automatically", the update installs at quit without a word: no badge */
  const badgeShown = computed(() => {
    const current = state.value
    return !!current && !['current', 'error'].includes(current.state) && !current.installOnQuit
  })

  const act = (): Promise<void> => api.invoke('app:update:action').catch(toastError)

  return { state, version, load, badgeShown, act }
})

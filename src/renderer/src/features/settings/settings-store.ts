// The preferences of this computer, kept by the main process (settings:get / settings:set).
import { DEFAULT_SETTINGS, type Settings, type SettingsPatch } from '@shared/settings/types'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { setLanguage } from '../../i18n'
import { api } from '../../services/api'
import { applyTheme, onSystemSchemeChange } from './theme'

export const useSettings = defineStore('settings', () => {
  const settings = ref<Settings>({ ...DEFAULT_SETTINGS })
  const loaded = ref(false)

  function show(next: Settings): void {
    settings.value = next
    setLanguage(next.lang)
    applyTheme(next.theme)
  }

  async function load(): Promise<void> {
    show(await api.invoke('settings:get'))
    loaded.value = true
    onSystemSchemeChange(() => applyTheme(settings.value.theme))
  }

  /** Saves a change; the page follows at once, the saved settings come back from the main process. */
  async function update(patch: SettingsPatch): Promise<void> {
    show({ ...settings.value, ...(patch as Partial<Settings>) })
    show(await api.invoke('settings:set', patch))
  }

  return { settings, loaded, load, update }
})

// Saving the settings dialog: a new configuration folder (copy the current configuration there?) reloads
// everything that lives in it; features follow the settings saved (onSettingsSaved).
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { toastError } from '../../ui/toast'
import { useQuickActions } from '../actions/actions-store'
import { useSavedPaths } from '../explorer/saved-paths-store'
import { useServers } from '../servers/servers-store'
import type { Settings } from '@shared/settings/types'
import { patchOf, type SettingsDraft } from './settings-draft'
import { useSettings } from './settings-store'

/** the things kept in the configuration folder, read again after it changes */
const configurationReloads: Array<() => Promise<void>> = []

export function reloadWithConfiguration(reload: () => Promise<void>): void {
  configurationReloads.push(reload)
}

async function reloadConfiguration(): Promise<void> {
  await Promise.all([
    useServers().load(),
    useQuickActions().load(),
    useSavedPaths().load(),
    ...configurationReloads.map(reload => reload()),
  ])
}

type SettingsPatch = ReturnType<typeof patchOf>

/** what a feature does once the settings are saved, from the settings before and the changes */
const savedHooks: Array<(before: Settings, patch: SettingsPatch) => void> = []

export function onSettingsSaved(hook: (before: Settings, patch: SettingsPatch) => void): void {
  savedHooks.push(hook)
}

/** -> saved */
export async function saveSettings(draft: SettingsDraft): Promise<boolean> {
  const store = useSettings()
  const before = store.settings
  try {
    const patch = patchOf(draft)
    const configChanged = patch.configPath !== before.configPath
    if (patch.configPath && configChanged) {
      const status = await api.invoke('settings:config-status', patch.configPath)
      patch.configPath = status.path
      patch.copyConfigOnChange =
        !status.hasConfig &&
        (await confirmChoice(t('settings.config_path'), t('settings.copy_confirm'), t('btn.copy'), t('btn.cancel')))
    }
    await store.update(patch)
    if (configChanged) await reloadConfiguration()
    for (const hook of savedHooks) hook(before, patch)
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

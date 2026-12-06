// Saving the settings dialog: a new configuration folder (copy the current configuration there?) reloads
// everything that lives in it; turning on automatic downloads fetches an update already announced.
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { toastError } from '../../ui/toast'
import { useQuickActions } from '../actions/actions-store'
import { useSavedPaths } from '../explorer/saved-paths-store'
import { useServers } from '../servers/servers-store'
import { useUpdate } from '../updates/update-store'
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
    const update = useUpdate()
    if (!before.autoDownload && patch.autoDownload && update.state?.state === 'available')
      api.invoke('app:update:download').catch(toastError)
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

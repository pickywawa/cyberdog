// Updates: the badge beside the version, Settings › Updates, and the download started when automatic downloads
// are turned on while an update is announced. Not in the Mac App Store edition (the App Store delivers them).
import { addBrandBadge } from '../../layout/brand'
import { api } from '../../services/api'
import { onStarted } from '../../startup'
import { toastError } from '../../ui/toast'
import { onSettingsSaved } from '../settings/save-settings'
import { addSettingsPage } from '../settings/settings-pages'
import UpdateBadge from './UpdateBadge.vue'
import UpdatesPage from './UpdatesPage.vue'
import { useUpdate } from './update-store'

export function registerUpdates(): void {
  addBrandBadge(UpdateBadge)
  addSettingsPage({
    name: 'updates',
    icon: 'download',
    label: 'settings.tab.updates',
    component: UpdatesPage,
    editsDraft: true,
  })
  onSettingsSaved((before, patch) => {
    if (!before.autoDownload && patch.autoDownload && useUpdate().state?.state === 'available')
      api.invoke('app:update:download').catch(toastError)
  })
  onStarted(() => useUpdate().load())
}

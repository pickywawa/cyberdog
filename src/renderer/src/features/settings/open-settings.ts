// Opens the settings, at a page (the account button opens its page).
import { api } from '../../services/api'
import { openDialog } from '../../ui/dialogs/dialogs'
import { useUpdate } from '../updates/update-store'
import SettingsDialog from './SettingsDialog.vue'

export async function openSettings(initialPage = 'general'): Promise<void> {
  if (!api.mas) await useUpdate().load()
  await openDialog(SettingsDialog, { initialPage })
}

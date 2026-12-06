// Opens the settings, at a page (the account button opens its page).
import { openDialog } from '../../ui/dialogs/dialogs'
import SettingsDialog from './SettingsDialog.vue'

export async function openSettings(initialPage = 'general'): Promise<void> {
  await openDialog(SettingsDialog, { initialPage })
}

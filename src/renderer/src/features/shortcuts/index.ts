// The keyboard shortcuts window: from the sidebar, the Help menu and ⌘/ (Ctrl+/).
import { addSidebarTool } from '../../layout/sidebar-tools'
import { api } from '../../services/api'
import { openDialog } from '../../ui/dialogs/dialogs'
import { onShortcut } from './keyboard'
import ShortcutsDialog from './ShortcutsDialog.vue'

export const showShortcuts = (): void => void openDialog(ShortcutsDialog, {})

export function registerShortcutsHelp(): void {
  addSidebarTool({ icon: 'keyboard', title: 'kb.title', shown: () => true, run: showShortcuts })
  onShortcut(['help'], () => {
    showShortcuts()
    return true
  })
  api.on('app:shortcuts', showShortcuts)
}

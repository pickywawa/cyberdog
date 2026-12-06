// Every feature adds what it brings to the shell (tabs, sidebar tools, settings pages, hooks of the server list).
import { api } from '../services/api'
import { toast } from '../ui/toast'
import { registerServerEditor } from './server-editor'
import { addSettingsPage } from './settings/settings-pages'
import UpdatesPage from './updates/UpdatesPage.vue'

export function registerFeatures(): void {
  api.on('toast', (message, error, ms) => toast(message, error, ms))
  registerServerEditor()
  if (!api.mas)
    addSettingsPage({
      name: 'updates',
      icon: 'download',
      label: 'settings.tab.updates',
      component: UpdatesPage,
      editsDraft: true,
    })
}

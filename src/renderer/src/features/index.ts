// Every feature adds what it brings to the shell (tabs, sidebar tools, settings pages, hooks of the server list).
import { api } from '../services/api'
import { toast } from '../ui/toast'
import { registerAccount } from './account'
import { registerActions } from './actions'
import { registerCertificates } from './certificates'
import { registerDashboard } from './dashboard'
import { registerDatabases } from './databases'
import { registerDocker } from './docker'
import { registerEditor } from './editor'
import { registerKube } from './kube'
import { registerLogs } from './logs'
import { registerProcesses } from './processes'
import { registerSavedPaths } from './saved-paths'
import { registerSchedules } from './schedules'
import { registerServices } from './services'
import { registerSshKeys } from './ssh-keys'
import { registerServerEditor } from './server-editor'
import { registerServerTab } from './server-tab'
import { registerServerViews } from './server-views'
import { registerSync } from './sync'
import { registerTerminal } from './terminal'
import { registerTransfers } from './transfers'
import { registerTunnels } from './tunnels'
import { registerVaults } from './vaults'
import { openSettings } from './settings/open-settings'
import { addSettingsPage } from './settings/settings-pages'
import { registerShortcutsHelp } from './shortcuts'
import { installShortcuts, onShortcut } from './shortcuts/keyboard'
import { installTabShortcuts } from './tabs/tab-shortcuts'
import UpdatesPage from './updates/UpdatesPage.vue'
import { registerWhatsNew } from './whats-new'

export function registerFeatures(): void {
  api.on('toast', (message, error, ms) => toast(message, error, ms))
  installShortcuts()
  installTabShortcuts()
  onShortcut(['settings'], () => void openSettings())
  registerServerEditor()
  registerServerTab()
  registerServerViews()
  registerTerminal()
  registerShortcutsHelp()
  registerEditor()
  registerDashboard()
  registerProcesses()
  registerServices()
  registerSchedules()
  registerLogs()
  registerDocker()
  registerKube()
  registerDatabases()
  registerCertificates()
  registerSshKeys()
  if (!api.mas) registerTunnels()
  registerTransfers()
  registerSavedPaths()
  registerSync()
  registerActions()
  registerWhatsNew()
  if (!api.mas) {
    registerAccount()
    registerVaults()
  }
  if (!api.mas)
    addSettingsPage({
      name: 'updates',
      icon: 'download',
      label: 'settings.tab.updates',
      component: UpdatesPage,
      editsDraft: true,
    })
}

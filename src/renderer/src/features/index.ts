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
import { registerSystemOpen } from './system-open'
import { registerTerminal } from './terminal'
import { registerTransfers } from './transfers'
import { registerTunnels } from './tunnels'
import { registerVaults } from './vaults'
import { openSettings } from './settings/open-settings'
import { registerShortcutsHelp } from './shortcuts'
import { installShortcuts, onShortcut } from './shortcuts/keyboard'
import { installTabShortcuts } from './tabs/tab-shortcuts'
import { registerUpdates } from './updates'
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
  registerTransfers()
  registerSavedPaths()
  registerSync()
  registerActions()
  // what the Mac App Store edition leaves out of its package (__MAS__ is a constant of the build)
  if (!__MAS__) {
    registerTunnels()
    registerSystemOpen()
    registerWhatsNew()
    registerUpdates()
    registerAccount()
    registerVaults()
  }
}

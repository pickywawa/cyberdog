// Secret vaults: the settings page of the connectors, and the servers pinned from them. Not in the Mac App Store
// edition (the command-line tools of the vaults are out of reach of the sandbox).
import { provideServerHooks } from '../servers/server-hooks'
import { addSettingsPage } from '../settings/settings-pages'
import { editVaultServer, vaultEntries } from './vault-dialogs'
import { vaultLogo } from './vault-providers'
import VaultsPage from './VaultsPage.vue'

export function registerVaults(): void {
  addSettingsPage({ name: 'vaults', icon: 'key', label: 'settings.vaults', component: VaultsPage })
  provideServerHooks({ editVaultServer: server => void editVaultServer(server), vaultEntries, vaultLogo })
}

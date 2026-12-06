// The Cyberdog account: the button beside the tabs, its settings page (sign-in and teams), the history of the shared
// servers and the invitation links opened with the app. Not in the Mac App Store edition.
import { addHeaderButton } from '../../layout/header-buttons'
import { api } from '../../services/api'
import { onStarted } from '../../startup'
import { provideServerHooks } from '../servers/server-hooks'
import { addSettingsPage } from '../settings/settings-pages'
import AccountButton from './AccountButton.vue'
import AccountPage from './AccountPage.vue'
import { showServerHistory } from './history'
import { joinFromLink } from './team-actions'

/** a link that opened the app before the window was ready */
async function takePendingInvite(): Promise<void> {
  const link = await api.invoke('invite:take').catch(() => null)
  if (link) await joinFromLink(link)
}

export function registerAccount(): void {
  addHeaderButton(AccountButton)
  addSettingsPage({ name: 'account', icon: 'user', label: 'account.connect', component: AccountPage })
  provideServerHooks({ history: server => showServerHistory({ teamId: server.teamId, id: server.id }) })
  api.on('invite:received', link => void joinFromLink(link))
  onStarted(takePendingInvite)
}

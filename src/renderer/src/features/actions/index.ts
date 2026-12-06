// Quick actions: the Actions view of an SSH server tab, the Actions submenu of a server, the Actions page of the
// settings, the action run when a server opens and the one typed in each new terminal.
import type { PublicServer, QuickAction } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import type { MenuEntry } from '../../ui/menu/menu'
import { openServer, sessionOfServer } from '../server-tab/open-server'
import { onSessionReady } from '../server-tab/server-tab-parts'
import type { ServerSession } from '../server-tab/server-session'
import { addServerView } from '../server-views'
import { provideServerHooks } from '../servers/server-hooks'
import { isShell } from '../servers/server-labels'
import { addSettingsPage } from '../settings/settings-pages'
import { onTerminalStarted, type TerminalDock, type TerminalPane } from '../terminal'
import { reviewShared, runAction, showActions } from './action-run'
import ActionsPanel from './ActionsPanel.vue'
import ActionsSettingsPage from './ActionsSettingsPage.vue'
import { editAction } from './actions-manage'
import { useQuickActions } from './actions-store'
import { actionFor, launchAction } from './launch'

/** the server's tab (opened if needed), its Actions view shown, then `then` */
function withActions(server: PublicServer, then: (session: ServerSession) => unknown): void {
  const session = sessionOfServer(server.id) ?? openServer(server)
  if (!session) return
  showActions(session)
  void then(session)
}

/** right-click on a server › Actions: its actions and the general ones; no action yet: a way to create one */
function serverActionsMenu(server: PublicServer): MenuEntry[] {
  const list = useQuickActions()
    .actions.filter(action => actionFor(action, server))
    .sort((x, y) => Number(!!y.serverId) - Number(!!x.serverId) || x.name.localeCompare(y.name))
  const entries: MenuEntry[] = list.length
    ? list.map((action: QuickAction) => ({
        label: action.name,
        icon: action.serverId ? 'server' : 'zap',
        run: () => withActions(server, session => runAction(session, action)),
      }))
    : [{ label: t('qa.none'), disabled: true }]
  return [
    ...entries,
    '-',
    { label: t('qa.add'), icon: 'plus', run: () => withActions(server, s => editAction(null, s.server)) },
  ]
}

/** the action of a new terminal is typed in its shell (it can change the folder or the environment of the session) */
async function typeTerminalAction(dock: TerminalDock, pane: TerminalPane): Promise<void> {
  const action = dock.server && launchAction(dock.server, 'termAction')
  if (!action || !(await reviewShared(action)) || pane.closed) return
  api.send('term:write', pane.id, action.script.trimEnd().replace(/\r?\n/g, '\r') + '\r')
}

export function registerActions(): void {
  addServerView({
    key: 'actions',
    icon: 'zap',
    title: 'bar.actions',
    shown: session => isShell(session.server),
    panel: ActionsPanel,
  })
  addSettingsPage({ name: 'actions', icon: 'zap', label: 'bar.actions', component: ActionsSettingsPage })
  provideServerHooks({ quickActions: serverActionsMenu })
  // the action chosen to run when the server opens
  onSessionReady(session => {
    const action = launchAction(session.server, 'startAction')
    if (action) void runAction(session, action, { auto: true })
  })
  onTerminalStarted((dock, pane) => void typeTerminalAction(dock, pane))
}

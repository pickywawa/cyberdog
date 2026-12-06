// The server tab: opening a server from the list, the folders remembered, the session restored at next launch.
import type { SessionTab } from '@shared/settings/types'
import { api } from '../../services/api'
import { onStarted } from '../../startup'
import { listenToClosedConnections } from '../explorer/connection'
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import { listenToChangedFiles, onFolderLoaded } from '../explorer/pane'
import { provideServerHooks } from '../servers/server-hooks'
import { useServers } from '../servers/servers-store'
import { useSettings } from '../settings/settings-store'
import { useTabs } from '../tabs/tabs-store'
import { rememberFolder } from './last-folders'
import { openServer, sessions } from './open-server'
import { installPaneShortcuts } from './pane-shortcuts'
import { sessionFolders } from './server-session'
import { onSessionChanged } from './server-tab-parts'

/** restoring the session: the tabs reopened are not remembered one by one */
let restoring = false

function rememberSession(): void {
  if (restoring || !useSettings().settings.restoreConnections) return
  const open: SessionTab[] = [...sessions.values()]
    .filter(session => !session.closed)
    .map(session => ({ serverId: session.server.id, terminal: session.terminalOpen, paths: sessionFolders(session) }))
  api.send('session:update', open)
}

async function restoreSession(): Promise<void> {
  if (!useSettings().settings.restoreConnections) return
  const saved = await api.invoke('session:get')
  restoring = true
  try {
    for (const item of saved) {
      const server = useServers().find(item.serverId)
      if (server) openServer(server, { terminal: item.terminal, path: item.paths[0], split: item.paths[1] })
    }
  } finally {
    restoring = false
    rememberSession()
  }
}

export function registerServerTab(): void {
  provideServerHooks({ open: openServer })
  provideExplorerHooks({
    openTab: (server, path) => {
      const saved = useServers().find(server.id)
      if (saved) openServer(saved, { path })
    },
  })
  onFolderLoaded(pane => {
    if (pane.main && !pane.local) rememberFolder(pane.server.id, pane.path)
    rememberSession()
  })
  useTabs().onChange(rememberSession)
  onSessionChanged(rememberSession)
  listenToClosedConnections()
  listenToChangedFiles()
  installPaneShortcuts()
  onStarted(restoreSession)
}

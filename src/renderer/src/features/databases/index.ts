// The databases of an SSH server, in a wide panel of its tab.
import { addServerView } from '../server-views/views'
import { isShell } from '../servers/server-labels'
import DatabasesPanel from './DatabasesPanel.vue'

export function registerDatabases(): void {
  addServerView({
    key: 'databases',
    icon: 'database',
    title: 'db.title',
    wide: true,
    shown: session => isShell(session.server),
    panel: DatabasesPanel,
  })
}

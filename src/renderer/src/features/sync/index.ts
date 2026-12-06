// Synchronized folders: the Sync panel of a server tab, the badge on the path of a synchronized folder, and the
// entries of the explorer's menus (synchronize a folder, compare the two panes of a tab).
import type { MenuEntry } from '../../ui/menu/menu'
import { t } from '../../i18n'
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import type { Pane } from '../explorer/pane'
import { sessionOfPane } from '../server-tab/open-server'
import { addServerView } from '../server-views'
import { useServers } from '../servers/servers-store'
import SyncBadge from './SyncBadge.vue'
import SyncPanel from './SyncPanel.vue'
import { comparePanes, editPair, listenToSync } from './sync-store'

/** dir: the folder the entry is about; the local pane only offers the comparison with the other pane */
function syncItems(pane: Pane, dir: string, { panes = true } = {}): MenuEntry[] {
  const session = sessionOfPane(pane)
  if (!session) return []
  const other = session.panes.find(p => p !== pane)
  const compare: MenuEntry[] =
    panes && other && other.local !== pane.local
      ? [{ label: t('sync.compare_panes'), icon: 'sync', run: () => void comparePanes(session) }]
      : []
  const server = useServers().servers.find(s => s.id === session.server.id) ?? session.server
  if (pane.local || !dir) return compare
  return [{ label: t('sync.menu'), icon: 'sync', run: () => void editPair(server, dir) }, ...compare]
}

export function registerSync(): void {
  addServerView({ key: 'sync', icon: 'sync', title: 'bar.sync', panel: SyncPanel })
  provideExplorerHooks({ syncItems, pathBadge: SyncBadge })
  listenToSync()
}

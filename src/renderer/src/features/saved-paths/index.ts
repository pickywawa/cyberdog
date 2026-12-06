// The panel of the saved folders, for every kind of server; "Manage" in the list under a pane's path opens it.
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import { sessions } from '../server-tab/open-server'
import { addServerView, openPanel } from '../server-views'
import PathsPanel from './PathsPanel.vue'

export function registerSavedPaths(): void {
  addServerView({ key: 'paths', icon: 'bookmark', title: 'bar.paths', panel: PathsPanel })
  provideExplorerHooks({
    managePaths: pane => {
      const session = [...sessions.values()].find(open => open.panes.includes(pane))
      if (session) openPanel(session, 'paths')
    },
  })
}

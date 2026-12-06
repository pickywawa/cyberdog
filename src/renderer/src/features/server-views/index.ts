// The views of a server tab: the panel beside the explorers and the bar of views at the right.
import { loadSize, setSizeVariable } from '../../ui/resize'
import { addServerTabPart, onSessionClosed } from '../server-tab/server-tab-parts'
import { closePanel } from './panel-state'
import RightBar from './RightBar.vue'
import ServerPanel from './ServerPanel.vue'

export { addServerView, type ServerView } from './views'
export { openPanel, closePanel, panelOf } from './panel-state'

export function registerServerViews(): void {
  setSizeVariable('rpw', Math.max(290, loadSize('rpw', 480)))
  setSizeVariable('epw', Math.max(420, loadSize('epw', Math.max(600, Math.round(innerWidth * 0.42)))))
  // in this order at the right of the explorers
  addServerTabPart('side', ServerPanel)
  addServerTabPart('side', RightBar)
  onSessionClosed(closePanel)
}

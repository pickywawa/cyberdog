// SSH port forwarding: the tunnels panel, the badge of the servers with active tunnels, and the tunnels started
// when their server opens. Not in the Mac App Store edition (a local listener needs network.server).
import { addServerView } from '../server-views'
import { onSessionOpened } from '../server-tab/server-tab-parts'
import { provideServerHooks } from '../servers/server-hooks'
import { isShell } from '../servers/server-labels'
import TunnelsPanel from './TunnelsPanel.vue'
import { activeTunnels, listenToTunnels, startAutomaticTunnels } from './tunnels-state'

export function registerTunnels(): void {
  addServerView({
    key: 'tunnels',
    icon: 'tunnel',
    title: 'tun.title',
    shown: session => isShell(session.server),
    panel: TunnelsPanel,
  })
  provideServerHooks({ activeTunnels })
  onSessionOpened(session => {
    if (isShell(session.server)) startAutomaticTunnels(session.server)
  })
  listenToTunnels()
}

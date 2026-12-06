// The systemd services of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import ServicesPanel from './ServicesPanel.vue'

export function registerServices(): void {
  addServerView({
    key: 'services',
    icon: 'cog',
    title: 'bar.services',
    shown: session => isShell(session.server),
    panel: ServicesPanel,
  })
}

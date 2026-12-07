// The health panel of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import { addHealthAlerts } from './dashboard-state'
import DashboardPanel from './DashboardPanel.vue'
import { packageAlerts } from './packages-state'

export { addHealthAlerts } from './dashboard-state'

export function registerDashboard(): void {
  addHealthAlerts(packageAlerts)
  addServerView({
    key: 'dashboard',
    icon: 'activity',
    title: 'bar.dashboard',
    shown: session => isShell(session.server),
    panel: DashboardPanel,
  })
}

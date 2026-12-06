// The health panel of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import DashboardPanel from './DashboardPanel.vue'

export { addHealthAlerts } from './dashboard-state'

export function registerDashboard(): void {
  addServerView({
    key: 'dashboard',
    icon: 'activity',
    title: 'bar.dashboard',
    shown: session => isShell(session.server),
    panel: DashboardPanel,
  })
}

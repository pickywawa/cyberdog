// The live logs of an SSH server (journal, units, files); the viewer is reused by Docker and Kubernetes.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import { listenToLogs } from './log-view'
import LogsPanel from './LogsPanel.vue'

export { openUnitLogs } from './logs-state'
export { createLogView, startLog, stopLog, type LogView } from './log-view'
export { default as LogViewer } from './LogViewer.vue'

export function registerLogs(): void {
  listenToLogs()
  addServerView({
    key: 'logs',
    icon: 'scroll',
    title: 'bar.logs',
    shown: session => isShell(session.server),
    panel: LogsPanel,
  })
}

// The processes of an SSH server (Linux /proc and procps, no agent).
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import ProcessesPanel from './ProcessesPanel.vue'

export function registerProcesses(): void {
  addServerView({
    key: 'processes',
    icon: 'processes',
    title: 'proc.title',
    shown: session => isShell(session.server),
    panel: ProcessesPanel,
  })
}

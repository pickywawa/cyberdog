// The Docker containers and images of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import DockerPanel from './DockerPanel.vue'

export { default as InspectionView } from './InspectionView.vue'

export function registerDocker(): void {
  addServerView({
    key: 'docker',
    icon: 'box',
    title: 'docker.title',
    shown: session => isShell(session.server),
    panel: DockerPanel,
  })
}

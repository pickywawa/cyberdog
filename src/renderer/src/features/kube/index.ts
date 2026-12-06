// Kubernetes through the kubectl of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import KubePanel from './KubePanel.vue'

export function registerKube(): void {
  addServerView({
    key: 'kube',
    icon: 'kube',
    title: 'kube.title',
    shown: session => isShell(session.server),
    panel: KubePanel,
  })
}

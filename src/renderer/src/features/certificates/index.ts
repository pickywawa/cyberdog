// The TLS certificates of an SSH server; their alerts also show in the health panel.
import { addHealthAlerts } from '../dashboard'
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import { certificateAlerts } from './certificate-state'
import CertificatesPanel from './CertificatesPanel.vue'

export function registerCertificates(): void {
  addServerView({
    key: 'certificates',
    icon: 'shield',
    title: 'cert.title',
    shown: session => isShell(session.server),
    panel: CertificatesPanel,
  })
  addHealthAlerts(certificateAlerts)
}

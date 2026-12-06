// The SSH keys of this computer and of an SSH server.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import KeysPanel from './KeysPanel.vue'

export function registerSshKeys(): void {
  addServerView({
    key: 'keys',
    icon: 'key',
    title: 'keys.title',
    shown: session => isShell(session.server),
    panel: KeysPanel,
  })
}

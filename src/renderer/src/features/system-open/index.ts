// "Open in Finder / File Explorer / Files": the entries of the server list and of the explorer's menus that hand a
// server to this computer's file manager (see @shared/files/system-open). Not in the Mac App Store edition.
import type { PublicServer } from '@shared/servers/types'
import { systemOpen, systemOpenLabel } from '@shared/files/system-open'
import { t } from '../../i18n'
import { api } from '../../services/api'
import type { MenuEntry } from '../../ui/menu/menu'
import { toastError } from '../../ui/toast'
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import type { Pane } from '../explorer/pane'
import { provideServerHooks } from '../servers/server-hooks'
import { useServers } from '../servers/servers-store'

function entries(server: PublicServer | undefined, dir: string): MenuEntry[] {
  if (!server || server.vaultId || !systemOpen(server, api.platform, dir)) return []
  const run = () => void api.invoke('files:openInSystem', server.id, dir).catch(toastError)
  return [{ label: t(systemOpenLabel(api.platform)), icon: 'monitor', run }]
}

export function registerSystemOpen(): void {
  provideServerHooks({ systemEntries: server => entries(server, '/') })
  provideExplorerHooks({
    systemItems: (pane: Pane, dir: string) =>
      pane.local || !dir
        ? []
        : entries(
            useServers().servers.find(s => s.id === pane.server.id),
            dir,
          ),
  })
}

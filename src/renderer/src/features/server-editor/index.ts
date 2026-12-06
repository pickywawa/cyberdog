// The server editor and the bastion routes: what they bring to the server list.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { provideServerHooks } from '../servers/server-hooks'
import { useServers } from '../servers/servers-store'
import { listenToBastionChallenges } from './bastion-challenges'
import { openServerEditor } from './open-server-editor'
import { routeChain } from './route'

/** "↪ via bastion1 → bastion2" under a server reached through bastions */
export function connectionLabel(server: PublicServer): string {
  if (server.networkAccess?.mode !== 'bastion') return ''
  const hops = routeChain(server, useServers().servers)
  const route = hops?.length ? hops.map(b => b.name).join(' → ') : t('bastion.missing')
  return `↪ ${t('bastion.via_short')} ${route}`
}

export function registerServerEditor(): void {
  provideServerHooks({ edit: (server, options) => openServerEditor(server, options), connectionLabel })
  listenToBastionChallenges()
}

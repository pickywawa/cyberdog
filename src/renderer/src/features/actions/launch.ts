// What happens when a server opens (Settings › Servers, and each server's Other options): open a terminal, run an
// action, type an action in each new terminal. Per server (settings.serverLaunch[id]): '' follows the general
// setting, 'none' turns the general action off for that server.
import type { LaunchPreferences } from '@shared/settings/types'
import type { PublicServer, QuickAction } from '@shared/servers/types'
import { t } from '../../i18n'
import type { SelectOption } from '../../ui/dialogs/form'
import { toastError } from '../../ui/toast'
import { isShell } from '../servers/server-labels'
import { useSettings } from '../settings/settings-store'
import { useAccount } from '../workspace/account-store'
import { useQuickActions } from './actions-store'

export type LaunchKey = 'startAction' | 'termAction'

/** Is the action offered on this server (its own, or a general one of a location the server sees)? */
export function actionFor(action: QuickAction, server: Pick<PublicServer, 'id' | 'teamId'>): boolean {
  const personal = useAccount().account.personalSpaceId
  const location = !action.teamId || action.teamId === personal || action.teamId === server.teamId
  return (!action.serverId || action.serverId === server.id) && location
}

export const launchPrefs = (serverId: string): Partial<LaunchPreferences> =>
  useSettings().settings.serverLaunch[serverId] ?? {}

export const autoTerminal = (server: PublicServer): boolean =>
  isShell(server) && (useSettings().settings.autoTerminal || !!launchPrefs(server.id).autoTerminal)

/** Are the SSH terminals of the server written to a log file (for every server, or for this one)? */
export const logsTerminals = (server: PublicServer): boolean =>
  isShell(server) && (useSettings().settings.termLog || !!launchPrefs(server.id).termLog)

/** The action to run for the server, if any. */
export function launchAction(server: PublicServer, key: LaunchKey): QuickAction | null {
  if (!isShell(server)) return null
  const own = launchPrefs(server.id)[key]
  const id = own === 'none' ? '' : own || useSettings().settings[key]
  const action = id ? useQuickActions().actions.find(a => a.id === id) : undefined
  return action && actionFor(action, server) ? action : null
}

/** The actions a select offers: the general ones, and with a server those of that server too. */
export function launchChoices(server?: PublicServer | null): QuickAction[] {
  return useQuickActions()
    .actions.filter(action => (server?.id ? actionFor(action, server) : !action.serverId))
    .sort((x, y) => Number(!!y.serverId) - Number(!!x.serverId) || x.name.localeCompare(y.name))
}

/** The options of a server's select: the general setting, none, then the actions. */
export function launchOptions(server: PublicServer | null, key: LaunchKey, own?: string): SelectOption[] {
  const general = useQuickActions().actions.find(a => a.id === useSettings().settings[key])
  const list: SelectOption[] = launchChoices(server).map(a => [
    a.id,
    a.serverId ? `${a.name} · ${t('qa.this_server')}` : a.name,
  ])
  if (own && own !== 'none' && !list.some(([id]) => id === own)) list.push([own, t('launch.missing')])
  return [
    ['', general ? t('launch.default_named', { name: general.name }) : t('launch.default')],
    ['none', t('launch.none')],
    ...list,
  ]
}

export async function saveLaunchPrefs(serverId: string | undefined, prefs: Partial<LaunchPreferences>): Promise<void> {
  if (!serverId) return
  const value = {
    autoTerminal: !!prefs.autoTerminal,
    startAction: prefs.startAction ?? '',
    termAction: prefs.termAction ?? '',
    termLog: !!prefs.termLog,
    agentForward: !!prefs.agentForward,
  }
  await useSettings()
    .update({ serverLaunch: { [serverId]: value } })
    .catch(toastError)
}

// The log button of a server's terminal: opens the log of the terminal in the editor of the tab. When the server's
// terminals are not logged yet (Settings › Terminal, or the server's Behaviour page), it offers to log them first:
// for this server only, and starting with the terminals already open.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { toast, toastError } from '../../ui/toast'
import { launchPrefs, logsTerminals, saveLaunchPrefs } from '../actions/launch'
import { openLog } from '../editor'
import { serverTarget } from '../servers/server-labels'
import { sessionOfDock } from './server-terminals'
import type { TerminalDock, TerminalPane } from './terminal-dock'

const running = (pane: TerminalPane | null | undefined): pane is TerminalPane =>
  !!pane && pane.kind === 'ssh' && !pane.closed

/** the terminal whose log is shown: the focused one, else the first SSH terminal still connected */
const paneOf = (dock: TerminalDock): TerminalPane | undefined =>
  running(dock.focused) ? dock.focused : dock.panes.find(running)

/** logging is asked for this server: -> enabled */
async function enableFor(server: PublicServer, dock: TerminalDock): Promise<boolean> {
  const message = t('termlog.enable_ask', { server: server.name || serverTarget(server) })
  if (!(await confirmChoice(t('termlog.title'), message, t('termlog.enable'), t('btn.cancel')))) return false
  await saveLaunchPrefs(server.id, { ...launchPrefs(server.id), termLog: true })
  // the terminals already open are logged from now on
  await Promise.all(dock.panes.filter(running).map(pane => api.invoke('termlog:start', pane.id).catch(() => null)))
  return true
}

export async function showTerminalLog(dock: TerminalDock): Promise<void> {
  const session = sessionOfDock(dock)
  const server = dock.server
  if (!session || !server) return
  if (!logsTerminals(server) && !(await enableFor(server, dock))) return
  const pane = paneOf(dock)
  try {
    let file = pane ? await api.invoke('termlog:file', pane.id) : null
    // logging was turned on after this terminal opened
    if (!file && pane) file = await api.invoke('termlog:start', pane.id)
    if (!file) return toast(t('termlog.none'))
    await openLog(session, file)
    // the keyboard stays with the terminal
    pane?.term.focus()
  } catch (error) {
    toastError(error)
  }
}

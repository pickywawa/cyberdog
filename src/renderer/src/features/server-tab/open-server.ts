// Opens a server in a new tab: its explorer at the folder asked (otherwise the last one seen on this server, or home),
// optionally a second explorer, and what the other features do when a server opens.
import type { PublicServer } from '@shared/servers/types'
import { serverHooks, type OpenServerOptions } from '../servers/server-hooks'
import type { Pane } from '../explorer/pane'
import { useTabs } from '../tabs/tabs-store'
import { lastFolder } from './last-folders'
import { addPane, closeSession, createSession, openFolder, type ServerSession } from './server-session'
import { sessionClosed, sessionClosing, sessionOpened, sessionReady } from './server-tab-parts'
import ServerTab from './ServerTab.vue'

/** the open server tabs, by tab id */
export const sessions = new Map<string, ServerSession>()

function tabTitle(server: PublicServer): string {
  const route = serverHooks.connectionLabel(server)
  return route ? `${server.name} · ${route}` : server.name
}

export function openServer(server: PublicServer, options: OpenServerOptions = {}): ServerSession | null {
  if (server.loading) return null
  const session = createSession(server)
  const tab = useTabs().add({
    kind: 'files',
    name: server.name,
    title: tabTitle(server),
    icon: 'folder',
    server,
    view: ServerTab,
    props: { session },
    beforeClose: () => sessionClosing(session),
    onClose: () => {
      sessions.delete(tab.id)
      closeSession(session)
      sessionClosed(session)
    },
  })
  sessions.set(tab.id, session)
  const [first] = session.panes
  if (options.split) addPane(session, options.split)
  if (first) session.active = first
  sessionOpened(session, options)
  if (first)
    void openFolder(first, options.path || lastFolder(server.id)).finally(() => {
      session.opening = false
      if (!session.closed) sessionReady(session)
    })
  return session
}

/** the server tab shown, if the active tab is one */
export const activeSession = (): ServerSession | undefined => {
  const id = useTabs().activeId
  return id ? sessions.get(id) : undefined
}

/** the tab a pane belongs to */
export const sessionOfPane = (pane: Pane): ServerSession | undefined =>
  [...sessions.values()].find(session => session.panes.includes(pane))

/** the first tab open on that server */
export const sessionOfServer = (serverId: string): ServerSession | undefined =>
  [...sessions.values()].find(session => session.server.id === serverId)

/** brings the tab of the session to the front */
export function showSession(session: ServerSession): void {
  const id = [...sessions].find(([, open]) => open === session)?.[0]
  if (id) useTabs().activate(id)
}

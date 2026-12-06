// What a server tab holds: the file connection shared by its explorers, its panes (one, two side by side, or the
// server next to this computer) and the one in use.
import type { PublicServer } from '@shared/servers/types'
import { reactive } from 'vue'
import { closeConnection, localConnection, serverConnection, type FileConnection } from '../explorer/connection'
import { createPane, disposePane, loadPane, type Pane } from '../explorer/pane'
import { LOCAL_PANE_SERVER } from '../servers/server-labels'

export interface ServerSession {
  server: PublicServer
  connection: FileConnection
  panes: Pane[]
  active: Pane
  /** the first folder is loading: the tab shows the connection loader */
  opening: boolean
  closed: boolean
  /** a terminal is open in the tab (reopened with the session) */
  terminalOpen: boolean
}

export function createSession(server: PublicServer): ServerSession {
  const connection = serverConnection(server)
  const first = createPane({ server, connection, main: true })
  return reactive({
    server,
    connection,
    panes: [first],
    active: first,
    opening: true,
    closed: false,
    terminalOpen: false,
  }) as ServerSession
}

/** the pane clicked becomes the one the keyboard and the panels act on */
export function focusPane(session: ServerSession, pane: Pane): void {
  session.active = pane
}

/** a folder that is gone (or not allowed any more) falls back to the home folder */
export async function openFolder(pane: Pane, path: string | null): Promise<void> {
  await loadPane(pane, path)
  if (path && pane.error && pane.connection.id) await loadPane(pane, null)
}

export function addPane(session: ServerSession, path: string | null, { local = false } = {}): Pane {
  const sort = session.active.sort
  const pane = local
    ? createPane({ server: LOCAL_PANE_SERVER, connection: localConnection(), local: true, sort })
    : createPane({ server: session.server, connection: session.connection, sort })
  session.panes.push(pane)
  session.active = pane
  void openFolder(pane, path)
  return pane
}

export function closePane(session: ServerSession, pane: Pane): void {
  if (session.panes.length < 2) return
  if (pane.local) closeConnection(pane.connection)
  disposePane(pane)
  session.panes.splice(session.panes.indexOf(pane), 1)
  const [first] = session.panes
  if (first) session.active = first
}

/** two explorers of the server side by side (compare, drag from one folder to the other) */
export function toggleSplit(session: ServerSession, pane: Pane): void {
  if (session.panes.length > 1) closePane(session, pane)
  else addPane(session, pane.path || null)
}

/** this computer's files next to the server */
export function toggleLocal(session: ServerSession): void {
  const local = session.panes.find(pane => pane.local)
  if (local) return closePane(session, local)
  const second = session.panes[1]
  if (second) closePane(session, second)
  addPane(session, null, { local: true })
}

export function closeSession(session: ServerSession): void {
  session.closed = true
  closeConnection(session.connection)
  for (const pane of session.panes) {
    if (pane.local) closeConnection(pane.connection)
    disposePane(pane)
  }
}

/** the folders of the server explorers (not the local pane); one still loading counts with the folder it opens */
export const sessionFolders = (session: ServerSession): string[] =>
  session.panes
    .filter(pane => !pane.local)
    .map(pane => pane.path || pane.wantedPath || '')
    .filter(Boolean)

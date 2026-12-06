// The file connection of a server tab (shared by its explorers), or of this computer for the local pane. It is
// opened on first use, once even when several panes ask for it together, and opened again after the server closed it.
import type { PublicServer } from '@shared/servers/types'
import { reactive } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { withCredentials } from '../servers/credentials'

export interface FileConnection {
  /** the connection id, null until opened (or after the server closed it) */
  id: string | null
  /** the folder opened first: the home of the user */
  home: string
  closed: boolean
}

const opening = new WeakMap<FileConnection, Promise<void>>()
const openers = new WeakMap<FileConnection, () => Promise<{ id: string; home: string }>>()
const connections = new Set<FileConnection>()

function create(open: () => Promise<{ id: string; home: string }>): FileConnection {
  const connection = reactive<FileConnection>({ id: null, home: '', closed: false })
  openers.set(connection, open)
  connections.add(connection)
  return connection
}

export const serverConnection = (server: PublicServer): FileConnection =>
  create(() => withCredentials(server, () => api.invoke('files:open', server.id)))

export const localConnection = (): FileConnection => create(() => api.invoke('files:openLocal'))

async function openNow(connection: FileConnection): Promise<void> {
  const opened = await openers.get(connection)?.()
  if (!opened) throw new Error(t('term.closed'))
  if (connection.closed) {
    await api.invoke('conn:close', opened.id)
    throw new Error(t('term.closed'))
  }
  Object.assign(connection, { id: opened.id, home: opened.home })
}

/** Opens the connection when it is not open yet. */
export async function ensureOpen(connection: FileConnection): Promise<void> {
  if (connection.id) return
  const pending = opening.get(connection) ?? openNow(connection).finally(() => opening.delete(connection))
  opening.set(connection, pending)
  await pending
}

/** The id of the open connection (opening it first). */
export async function connectionId(connection: FileConnection): Promise<string> {
  await ensureOpen(connection)
  if (!connection.id) throw new Error(t('term.closed'))
  return connection.id
}

export function closeConnection(connection: FileConnection): void {
  connection.closed = true
  connections.delete(connection)
  if (connection.id) api.invoke('conn:close', connection.id).catch(() => {})
  connection.id = null
}

/** the server closed a connection: it is opened again on next use */
export function listenToClosedConnections(): void {
  api.on('conn:closed', id => {
    for (const connection of connections) if (connection.id === id) connection.id = null
  })
}

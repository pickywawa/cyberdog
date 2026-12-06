// The entries of a configuration export, as the export dialog lists them.
import type { ConfigCatalog } from '@shared/ipc/contract'
import { t } from '../../i18n'

export const EXPORT_KINDS = ['groups', 'servers', 'actions', 'paths'] as const
export type ExportKind = (typeof EXPORT_KINDS)[number]

export interface ExportItem {
  id: string
  name: string
  detail: string
}

const serverName = (catalog: ConfigCatalog, id: string): string =>
  catalog.servers.find(server => server.id === id)?.name ?? t('config.missing_server')

/** The entries of one kind, with their name and detail line. */
export const exportItems = (kind: ExportKind, catalog: ConfigCatalog): ExportItem[] =>
  catalog[kind].map(item => ({
    id: item.id,
    name: String(item.name || ('path' in item ? item.path : '') || ''),
    detail: exportItemDetail(kind, item, catalog),
  }))

/** The line under an entry: the address of a server, the server of a folder or of an action. */
export function exportItemDetail(
  kind: ExportKind,
  item: ConfigCatalog[ExportKind][number],
  catalog: ConfigCatalog,
): string {
  switch (kind) {
    case 'servers': {
      const server = item as ConfigCatalog['servers'][number]
      return `${server.user}@${server.host}:${server.port}`
    }
    case 'paths': {
      const path = item as ConfigCatalog['paths'][number]
      return `${path.path} · ${path.serverId ? serverName(catalog, path.serverId) : t('config.global')}`
    }
    case 'actions': {
      const action = item as ConfigCatalog['actions'][number]
      const server = action.serverId ? serverName(catalog, action.serverId) + ' · ' : ''
      return server + (action.script.split('\n')[0] ?? '').slice(0, 100)
    }
    default:
      return ''
  }
}

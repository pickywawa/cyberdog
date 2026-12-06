// The summary beside the editor: type, name, address, login, authentication, network, location.
import { computed } from 'vue'
import { t } from '../../i18n'
import { STORED_KEY, type EditorState } from './editor-state'
import { editorText } from './editor-texts'
import { SERVER_TYPE_ICONS } from './server-types'
import { storageFieldShown, type StorageField } from './storage-fields'
import type { Keys } from './use-keys'
import type { Network } from './use-network'
import type { Scope } from './use-scope'

export interface SummaryRow {
  key: string
  icon: string
  label: string
  value: string
}

const DASH = '—'

function urlHost(url: string): string {
  try {
    return url ? new URL(url).host : ''
  } catch {
    return url
  }
}

/** the address of a server of another type, read from its own fields */
function storageAddress(state: EditorState, fields: StorageField[]): { host: string; user: string } {
  const values: Record<string, unknown> = { type: state.type, ...state.storage }
  const pick = (keys: string[]) => {
    const field = fields.find(f => keys.includes(f.map ?? f.name) && storageFieldShown(f, values))
    return field ? String(values[field.name] ?? '').trim() : ''
  }
  const host = pick(['host'])
  const port = pick(['port'])
  return { host: host ? host + (port ? ' : ' + port : '') : urlHost(pick(['url'])), user: pick(['user']) }
}

function authSummary(state: EditorState, keys: Keys): string {
  if (state.authMode !== 'key') return editorText('passwordLabel')
  if (keys.chosen.value) return `${editorText('key')} · ${String(keys.chosen.value.name ?? keys.chosen.value.path)}`
  return editorText('key') + (state.key === STORED_KEY ? ' · ' + editorText('storedKey') : '')
}

function networkSummary(state: EditorState, network: Network): string | null {
  if (state.type === 'ssh') {
    if (state.mode !== 'bastion') return t('bastion.direct')
    const bastion = network.bastion.value
    return bastion ? `${editorText('viaShort')} ${bastion.name}` : editorText('viaTitle')
  }
  const proxy = state.storage.proxyType
  if (!proxy || !['ftp', 's3', 'azure', 'azurefiles', 'webdav', 'dropbox', 'onedrive', 'gdrive'].includes(state.type))
    return null
  if (proxy === 'none') return t('bastion.direct')
  return editorText('proxyVia').replace('{type}', proxy === 'http' ? 'HTTP' : 'SOCKS5')
}

/** the host and login shown: an SSH server's own fields, or those of the storage form (no login: null) */
function addressSummary(state: EditorState, fields: StorageField[]): { host: string; user: string | null } {
  if (state.type !== 'ssh') {
    const other = storageAddress(state, fields)
    return { host: other.host, user: other.user || null }
  }
  const host = state.host.trim()
  return { host: host && `${host} : ${state.port || 22}`, user: state.user.trim() || DASH }
}

const row = (key: string, icon: string, label: string, value: string | null): SummaryRow | null =>
  value === null ? null : { key, icon, label, value }

export function useSummary(
  state: EditorState,
  fields: StorageField[],
  parts: { keys: Keys; network: Network; scope: Scope },
) {
  return computed<SummaryRow[]>(() => {
    const ssh = state.type === 'ssh'
    const { host, user } = addressSummary(state, fields)
    const location = parts.scope.signedIn.value && ssh ? parts.scope.name.value : null
    const rows = [
      row('type', SERVER_TYPE_ICONS[state.type] ?? 'server', t('f.type'), t('type.' + state.type)),
      row('name', 'server', t('f.name'), state.name.trim() || DASH),
      row('host', 'network', editorText('hostLabel'), host || DASH),
      row('user', 'user', editorText('userLabel'), user),
      row('auth', 'key', editorText('authLabel'), ssh ? authSummary(state, parts.keys) : null),
      row('network', 'monitor', t('bastion.network'), networkSummary(state, parts.network)),
      row('location', 'pin', editorText('locationLabel'), location),
    ]
    return rows.filter((entry): entry is SummaryRow => entry !== null)
  })
}

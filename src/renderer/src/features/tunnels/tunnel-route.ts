// How a tunnel reads, and the form that edits one. A remote tunnel listens on the server and reaches this computer;
// the form has separate fields for each side so that switching the type keeps sensible defaults.
import type { TunnelDef, TunnelDraft, TunnelStatus, TunnelType } from '@shared/workspace/types'
import type { FormField, FormValues } from '../../ui/dialogs/form'

type Translate = (key: string, vars?: Record<string, unknown>) => string

export const TUNNEL_TYPES: TunnelType[] = ['local', 'remote', 'dynamic']

export const isLoopback = (host: string): boolean => ['127.0.0.1', 'localhost', '::1'].includes(host.trim())

export const hostPort = (host: string, port: number | string): string =>
  `${host.includes(':') ? `[${host}]` : host}:${port}`

export function tunnelRoute(def: TunnelDef, status?: TunnelStatus): string {
  const bind = hostPort(def.bindHost, status?.boundPort || def.bindPort)
  if (def.type === 'dynamic') return `SOCKS5 · ${bind}`
  const dest = hostPort(def.destHost ?? '', def.destPort ?? '')
  return def.type === 'local' ? `${bind} → ${dest}` : `${bind} ⇠ ${dest}`
}

/** the address to give to a client of an active local or dynamic tunnel */
export function tunnelAddress(def: TunnelDef, status: TunnelStatus): string {
  const host = def.bindHost === '0.0.0.0' ? '127.0.0.1' : def.bindHost
  const address = hostPort(host, status.boundPort || def.bindPort)
  return def.type === 'dynamic' ? `socks5://${address}` : address
}

export const isRunning = (status?: TunnelStatus): boolean => status?.state === 'starting' || status?.state === 'active'

export function statusText(status: TunnelStatus | undefined, t: Translate, errorText: (e: Error) => string): string {
  switch (status?.state) {
    case 'active':
      return t('tun.active', { n: status.connections })
    case 'starting':
      return t('tun.starting')
    case 'error':
      return errorText(new Error(status.error || 'tunnel.failed'))
    default:
      return t('tun.stopped')
  }
}

const NEW_TUNNEL = { bindHost: '127.0.0.1', bindPort: '', destHost: '127.0.0.1', destPort: '', auto: false }

/** [field, label, placeholder, the types it is shown for] */
type AddressField = readonly [name: string, label: string, placeholder: string, types: TunnelType[]]

const ADDRESS_FIELDS = {
  bindHost: ['bindHost', 'tun.bind_host_local', '127.0.0.1', ['local', 'dynamic']],
  bindPort: ['bindPort', 'tun.bind_port_local', '5433', ['local', 'dynamic']],
  destHost: ['destHost', 'tun.dest_host_server', '127.0.0.1', ['local']],
  destPort: ['destPort', 'tun.dest_port_server', '5432', ['local']],
  rBindHost: ['rBindHost', 'tun.bind_host_server', 'localhost', ['remote']],
  rBindPort: ['rBindPort', 'tun.bind_port_server', '8080', ['remote']],
  rDestHost: ['rDestHost', 'tun.dest_host_local', '127.0.0.1', ['remote']],
  rDestPort: ['rDestPort', 'tun.dest_port_local', '3000', ['remote']],
} satisfies Record<string, AddressField>

/** the fields of the form; `def` is the tunnel edited, otherwise a new one of the type `preset` */
export function tunnelFields(def: TunnelDef | null, preset: TunnelType, t: Translate): FormField[] {
  const d = def ?? { ...NEW_TUNNEL, name: '', type: preset }
  const local = d.type === 'local'
  const remote = d.type === 'remote'
  const field = ([name, label, placeholder, types]: AddressField, value: unknown): FormField => ({
    name,
    label: t(label),
    value: value == null ? '' : String(value),
    placeholder,
    types,
  })
  const F = ADDRESS_FIELDS
  return [
    {
      name: 'type',
      label: t('tun.type'),
      type: 'select',
      value: d.type,
      options: TUNNEL_TYPES.map(type => [type, t('tun.type_' + type)] as const),
    },
    { name: 'name', label: t('tun.name'), value: d.name, placeholder: t('tun.name_ph') },
    field(F.bindHost, remote ? '127.0.0.1' : d.bindHost),
    field(F.bindPort, remote ? '' : d.bindPort),
    field(F.destHost, local ? d.destHost : '127.0.0.1'),
    field(F.destPort, local ? d.destPort : ''),
    field(F.rBindHost, remote ? d.bindHost : 'localhost'),
    field(F.rBindPort, remote ? d.bindPort : ''),
    field(F.rDestHost, remote ? d.destHost : '127.0.0.1'),
    field(F.rDestPort, remote ? d.destPort : ''),
    { name: 'auto', label: t('tun.auto'), type: 'checkbox', value: d.auto },
  ]
}

/** the tunnel to save from the values of the form */
export function tunnelDraft(values: FormValues, serverId: string, id?: string): TunnelDraft {
  const text = (name: string) => String(values[name] ?? '')
  const type = text('type') as TunnelType
  const remote = type === 'remote'
  const draft: TunnelDraft = {
    id,
    serverId,
    type,
    name: text('name'),
    auto: values.auto === true,
    bindHost: text(remote ? 'rBindHost' : 'bindHost'),
    bindPort: text(remote ? 'rBindPort' : 'bindPort'),
  }
  if (type === 'dynamic') return draft
  return {
    ...draft,
    destHost: text(remote ? 'rDestHost' : 'destHost'),
    destPort: text(remote ? 'rDestPort' : 'destPort'),
  }
}

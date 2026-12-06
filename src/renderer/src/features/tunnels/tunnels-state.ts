// The tunnels of every server. They run in the main process and outlive the tab: they stop when switched off or
// when the application quits. Starting one asks the passphrase or the password like the terminal does.
import type { PublicServer } from '@shared/servers/types'
import type { TunnelDef, TunnelDraft, TunnelList, TunnelStatus, TunnelType } from '@shared/workspace/types'
import { shallowReactive, shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { withCredentials } from '../servers/credentials'
import { useServers } from '../servers/servers-store'
import { isLoopback, isRunning, tunnelAddress, tunnelDraft, tunnelFields, tunnelRoute } from './tunnel-route'

const defs = shallowRef<TunnelDef[]>([])
const states = shallowReactive(new Map<string, TunnelStatus>())

export const tunnelsOf = (serverId: string): TunnelDef[] => defs.value.filter(def => def.serverId === serverId)
export const statusOf = (id: string): TunnelStatus | undefined => states.get(id)
export const activeTunnels = (serverId: string): number =>
  tunnelsOf(serverId).filter(def => states.get(def.id)?.state === 'active').length

function applyList(list: TunnelList): void {
  defs.value = list.defs
  states.clear()
  list.states.forEach(status => states.set(status.id, status))
}

function setStatus(status: TunnelStatus): void {
  if (status.state === 'stopped') states.delete(status.id)
  else states.set(status.id, status)
}

export function listenToTunnels(): void {
  api.on('tunnels:state', setStatus)
  api.invoke('tunnels:list').then(applyList, () => {})
}

const tunnelName = (def: TunnelDef): string => def.name || tunnelRoute(def)

export async function startTunnel(def: TunnelDef): Promise<void> {
  const server = useServers().servers.find(s => s.id === def.serverId)
  const start = () => api.invoke('tunnels:start', def.id)
  try {
    await (server ? withCredentials(server, start) : start())
  } catch (error) {
    if (error instanceof Error && error.message === 'tunnel.cancelled') return
    toast(`${tunnelName(def)} — ${errorText(error)}`, true, 6000)
  }
}

export const stopTunnel = (def: TunnelDef): Promise<unknown> =>
  api.invoke('tunnels:stop', def.id).catch((error: unknown) => toast(errorText(error), true))

/** the tunnels marked "start automatically" go up when their server opens */
export function startAutomaticTunnels(server: PublicServer): void {
  tunnelsOf(server.id)
    .filter(def => def.auto && !isRunning(states.get(def.id)))
    .forEach(def => void startTunnel(def))
}

/** a checkbox the user ticks to go on */
async function confirmed(title: string, label: string, ok: string): Promise<boolean> {
  const values = await formDialog(title, [{ name: 'ok', type: 'checkbox', label }], ok)
  return values?.ok === true
}

/** listening on another address than loopback lets other machines use the tunnel */
const confirmExposed = (type: TunnelType, host: string): Promise<boolean> =>
  confirmed(
    t('tun.exposed_title'),
    t(type === 'remote' ? 'tun.exposed_remote' : 'tun.exposed_local', { host }),
    t('tun.exposed_ok'),
  )

/** saves the tunnel and starts it when it is new or was running */
async function saveTunnel(draft: TunnelDraft, def: TunnelDef | null): Promise<void> {
  try {
    const wasRunning = !!def && isRunning(states.get(def.id))
    const list = await api.invoke('tunnels:save', draft)
    applyList(list)
    const saved = list.defs.find(item => item.id === list.id)
    if (saved && (wasRunning || !def)) await startTunnel(saved)
  } catch (error) {
    toast(errorText(error), true)
  }
}

export async function editTunnel(serverId: string, def: TunnelDef | null, preset: TunnelType = 'local'): Promise<void> {
  const fields = tunnelFields(def, preset, t)
  const ok = t(def ? 'btn.save' : 'tun.add_ok')
  const values = await formDialog(t(def ? 'tun.edit' : 'tun.add'), fields, ok, { cls: 'tunnel-form' })
  if (!values) return
  const draft = tunnelDraft(values, serverId, def?.id)
  const exposed = !!draft.bindHost.trim() && !isLoopback(draft.bindHost)
  if (exposed && !(await confirmExposed(draft.type, draft.bindHost))) return
  await saveTunnel(draft, def)
}

export async function deleteTunnel(def: TunnelDef): Promise<void> {
  const label = t('tun.delete_confirm', { name: tunnelName(def) })
  if (!(await confirmed(t('tun.delete_title'), label, t('qa.delete')))) return
  try {
    applyList(await api.invoke('tunnels:delete', def.id))
  } catch (error) {
    toast(errorText(error), true)
  }
}

export async function copyAddress(def: TunnelDef, status: TunnelStatus): Promise<void> {
  try {
    await navigator.clipboard.writeText(tunnelAddress(def, status))
    toast(t('tun.copied'))
  } catch (error) {
    toast(errorText(error), true)
  }
}

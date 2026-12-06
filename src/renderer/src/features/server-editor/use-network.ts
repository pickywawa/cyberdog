// How the server is reached: directly, or through a bastion of the same location; and the groups of that location.
import type { PublicServer } from '@shared/servers/types'
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import { useServers } from '../servers/servers-store'
import type { EditorState } from './editor-state'
import { editorText } from './editor-texts'
import { canBeBastion, routeChain } from './route'

const bastionText = (key: string): string => t('bastion.' + key)

function gatewayLabel(server: PublicServer, servers: readonly PublicServer[]): string {
  const vault = server.vaultId ? ' · ' + server.vaultName : ''
  const route =
    server.networkAccess?.mode === 'bastion'
      ? ' · ↪ ' + (routeChain(server, servers) ?? []).map(b => b.name).join(' → ')
      : ''
  return `${editorText('viaShort')} ${server.name} · ${server.host}:${server.port}${vault}${route}`
}

export interface RouteNode {
  name: string
  detail: string
}

export function useNetwork(state: EditorState, selfId: string | undefined) {
  const servers = useServers()
  const search = ref('')

  const inScope = computed(() => servers.servers.filter(s => (s.teamId ?? '') === state.teamId))
  const searchShown = computed(() => inScope.value.length > 8)

  const candidates = computed(() => {
    const query = search.value.toLowerCase()
    return inScope.value.filter(
      s =>
        !s.loading &&
        s.id !== selfId &&
        canBeBastion(s, { id: selfId }, servers.servers, !!state.teamId) &&
        (!query || `${s.name} ${s.host}`.toLowerCase().includes(query)),
    )
  })

  const gatewayOptions = computed(() => {
    const options = [
      { value: '', label: `${bastionText('direct')} — ${editorText('device')}`, disabled: false },
      ...candidates.value.map(s => ({ value: s.id, label: gatewayLabel(s, servers.servers), disabled: false })),
    ]
    const chosen = state.mode === 'bastion' ? state.bastionId : ''
    if (chosen && !candidates.value.some(s => s.id === chosen))
      options.push({ value: chosen, label: bastionText('missing'), disabled: true })
    return options
  })

  const bastion = computed(() => (state.mode === 'bastion' ? servers.find(state.bastionId) : undefined))

  /** this computer, the bastions, then the server */
  const routeNodes = computed<RouteNode[]>(() => {
    const b = bastion.value
    const hops = b ? (routeChain(b, servers.servers) ?? []) : []
    const target = {
      name: state.name || t('f.host'),
      detail: `${state.host || 'serveur.example.com'}:${state.port || 22}`,
    }
    if (state.mode !== 'bastion') return [{ name: bastionText('this_device'), detail: editorText('device') }, target]
    return [
      { name: bastionText('this_device'), detail: editorText('device') },
      ...hops.map(h => ({ name: h.name, detail: `${h.host}:${h.port}` })),
      { name: b?.name ?? bastionText('choose'), detail: b ? `${b.host}:${b.port}` : '' },
      target,
    ]
  })

  const groupsInScope = computed(() => servers.groups.filter(g => (g.teamId ?? '') === state.teamId))

  function chooseGateway(id: string): void {
    state.bastionId = id
    state.mode = id ? 'bastion' : 'direct'
  }

  return { search, searchShown, gatewayOptions, bastion, routeNodes, groupsInScope, chooseGateway }
}

export type Network = ReturnType<typeof useNetwork>

<script setup lang="ts">
// A server of the sidebar: a click opens it, a right click shows its menu, it can be dragged.
import type { PublicServer } from '@shared/servers/types'
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { openMenu } from '../../ui/menu/menu'
import { canManage, serverMenu } from './server-actions'
import { serverHooks } from './server-hooks'
import { isShell, serverAddress, tileStyle } from './server-labels'
import { serverDrag } from './server-drag'
import { useServers } from './servers-store'

const props = defineProps<{ server: PublicServer; active: boolean; inGroup: boolean }>()
const servers = useServers()
const over = ref(false)

const local = computed(() => !props.server.teamId && !props.server.vaultId)
const tunnels = computed(() => serverHooks.activeTunnels(props.server.id))
const connectionLabel = computed(() => serverHooks.connectionLabel(props.server))
const editTitle = computed(() => {
  if (props.server.vaultId) return t('vault.edit_server')
  return t(canManage(props.server) ? 'srv.edit_tip' : 'team.permissions')
})

/** a double-click is one click: its second click (detail 2) opens nothing more */
function open(event: MouseEvent): void {
  if (event.detail <= 1) serverHooks.open(props.server)
}

function edit(): void {
  if (props.server.vaultId) serverHooks.editVaultServer(props.server)
  else void serverHooks.edit(props.server)
}

function showMenu(event: MouseEvent): void {
  openMenu(event.clientX, event.clientY, serverMenu(props.server))
}

function startDrag(event: DragEvent): void {
  serverDrag.serverId = props.server.id
  serverDrag.groupId = null
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function dragOver(event: DragEvent): void {
  if (!serverDrag.serverId) return
  event.preventDefault()
  over.value = true
}

function drop(): void {
  over.value = false
  if (serverDrag.serverId) void servers.dropServerOn(serverDrag.serverId, props.server)
}
</script>

<template>
  <li v-if="server.loading" class="srv loading" aria-busy="true">
    <div class="txt">
      <span class="name">{{ server.name }}</span>
      <small class="host">…</small>
    </div>
    <span class="server-spinner"></span>
  </li>
  <li
    v-else
    class="srv"
    :class="{ active, 'in-group': inGroup, over }"
    :draggable="local"
    tabindex="0"
    data-testid="server-row"
    @click="open"
    @keydown.enter.self="serverHooks.open(server)"
    @contextmenu.prevent="showMenu"
    @dragstart="startDrag"
    @dragend="serverDrag.serverId = null"
    @dragover="dragOver"
    @dragleave="over = false"
    @drop.prevent.stop="drop"
  >
    <span class="tile" :style="tileStyle(server.name)"><AppIcon :name="isShell(server) ? 'server' : 'cloud'" /></span>
    <div class="txt">
      <span class="name" data-testid="server-name">
        {{ server.name }}
        <span v-if="tunnels" class="srv-tunnels" :title="t('tun.badge', { n: tunnels })"
          ><AppIcon name="tunnel"
        /></span>
      </span>
      <span class="host">{{ serverAddress(server) }}</span>
      <small v-if="connectionLabel" class="srv-connection-label" :title="connectionLabel">{{ connectionLabel }}</small>
    </div>
    <button
      v-if="local"
      class="ib fav"
      :class="{ favon: server.favorite }"
      :title="t(server.favorite ? 'fav.remove' : 'fav.add')"
      @click.stop="servers.setFavorite(server, !server.favorite)"
    >
      <AppIcon name="star" />
    </button>
    <button class="ib edit" :disabled="!canManage(server) && !server.vaultId" :title="editTitle" @click.stop="edit">
      <AppIcon name="pencil" />
    </button>
  </li>
</template>

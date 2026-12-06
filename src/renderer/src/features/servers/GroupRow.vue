<script setup lang="ts">
// A group of the sidebar: a click folds it; a server dropped on it joins it; groups are reordered by dragging.
import type { Group } from '@shared/servers/types'
import { ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { openMenu } from '../../ui/menu/menu'
import { groupForm, groupMenu } from './server-actions'
import { serverDrag } from './server-drag'
import { useServers } from './servers-store'

const props = defineProps<{ group: Group; count: number; collapsed: boolean }>()
const servers = useServers()
const over = ref(false)

function startDrag(event: DragEvent): void {
  serverDrag.groupId = props.group.id
  serverDrag.serverId = null
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function dragOver(event: DragEvent): void {
  if (!serverDrag.serverId && (!serverDrag.groupId || serverDrag.groupId === props.group.id)) return
  event.preventDefault()
  over.value = true
}

function drop(): void {
  over.value = false
  const moved = serverDrag.serverId && servers.find(serverDrag.serverId)
  if (moved) void servers.moveToGroup(moved, props.group.id)
  else if (serverDrag.groupId) void servers.dropGroupOn(serverDrag.groupId, props.group)
}
</script>

<template>
  <li
    class="grp"
    :class="{ collapsed, over }"
    :draggable="!group.teamId"
    :title="t('grp.collapse')"
    @click="servers.toggleGroup(group)"
    @contextmenu.prevent="openMenu($event.clientX, $event.clientY, groupMenu(group))"
    @dragstart="startDrag"
    @dragend="serverDrag.groupId = null"
    @dragover="dragOver"
    @dragleave="over = false"
    @drop.prevent="drop"
  >
    <span class="chev"><AppIcon name="chevron-right" /></span>
    <span class="gname">{{ group.name }}</span>
    <span class="gcount">{{ count }}</span>
    <button
      class="ib fav"
      :class="{ favon: group.favorite }"
      :title="t(group.favorite ? 'fav.remove' : 'fav.add')"
      @click.stop="servers.setGroupFavorite(group, !group.favorite)"
    >
      <AppIcon name="star" />
    </button>
    <button
      class="ib edit"
      :title="t('grp.rename')"
      :disabled="!!group.teamId && !group.canEditServers"
      @click.stop="groupForm(group)"
    >
      <AppIcon name="pencil" />
    </button>
  </li>
</template>

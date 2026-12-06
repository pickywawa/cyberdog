<script setup lang="ts">
// The saved folders, under the path of a pane: this server's then every server's; save the folder shown.
import type { SavedPath } from '@shared/servers/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { explorerHooks } from './explorer-hooks'
import { loadPane, type Pane } from './pane'
import { useSavedPaths } from './saved-paths-store'

const props = defineProps<{ pane: Pane }>()
const emit = defineEmits<{ done: [] }>()

const saved = useSavedPaths()
const rows = computed(() => {
  const { here, all } = saved.pathsFor(props.pane.server)
  return [...here, ...all]
})

function go(entry: SavedPath): void {
  emit('done')
  void loadPane(props.pane, entry.path)
}

function saveCurrent(): void {
  emit('done')
  void saved.edit(null, props.pane.server, props.pane.path)
}

function manage(): void {
  emit('done')
  explorerHooks.managePaths?.(props.pane)
}
</script>

<template>
  <div class="pathsbox">
    <div v-if="!rows.length" class="msg small">{{ t('paths.none') }}</div>
    <div v-for="entry in rows" :key="entry.id" class="pb-row" :title="entry.path" @click="go(entry)">
      <span class="ps-ic"><AppIcon :name="entry.serverId ? 'bookmark' : 'globe'" /></span>
      <b>{{ entry.name || entry.path }}</b>
      <span v-if="entry.name" class="pb-path">{{ entry.path }}</span>
    </div>
    <hr />
    <div class="pb-act" @click="saveCurrent">
      <span><AppIcon name="plus" /></span><span>{{ t('paths.current') }}</span>
    </div>
    <div v-if="explorerHooks.managePaths" class="pb-act" @click="manage">
      <span><AppIcon name="cog" /></span><span>{{ t('paths.manage') }}</span>
    </div>
  </div>
</template>

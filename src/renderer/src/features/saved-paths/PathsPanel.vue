<script setup lang="ts">
// The saved folders panel: those of this server and those of every server; a click opens one in the active pane.
import type { SavedPath } from '@shared/servers/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { loadPane, setBox } from '../explorer/pane'
import { useSavedPaths } from '../explorer/saved-paths-store'
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import { useAccount } from '../workspace/account-store'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const saved = useSavedPaths()
const account = useAccount()
const groups = computed(() => {
  const { here, all } = saved.pathsFor(props.session.server)
  return [
    { title: 'paths.this', list: here, everywhere: false },
    { title: 'paths.all', list: all, everywhere: true },
  ]
})

const add = (everywhere: boolean): Promise<void> =>
  saved.edit(null, props.session.server, props.session.active.path, everywhere)

function go(entry: SavedPath): void {
  const pane = props.session.active
  setBox(pane, 'paths', false)
  void loadPane(pane, entry.path)
}

const editable = (entry: SavedPath): boolean => !entry.teamId || !!entry.canEditServers
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('paths.current')" @click="add(false)"><AppIcon name="bookmark" /></button>
    </template>
    <template v-for="group in groups" :key="group.title">
      <div class="ps-head">
        <h4>{{ t(group.title) }}</h4>
        <button class="ib" :title="t('paths.add')" @click="add(group.everywhere)"><AppIcon name="plus" /></button>
      </div>
      <div v-if="!group.list.length" class="msg small">{{ t('paths.none') }}</div>
      <div v-for="entry in group.list" :key="entry.id" class="ps-row" :title="entry.path" @click="go(entry)">
        <span class="ps-ic"><AppIcon name="folder" /></span>
        <div class="svc-main">
          <b>{{ entry.name || entry.path }}</b>
          <small class="dim">{{ account.scopeName(entry) }}</small>
          <small v-if="entry.name" class="dim mono">{{ entry.path }}</small>
        </div>
        <span v-if="editable(entry)" class="svc-btns">
          <button class="ib" :title="t('qa.edit')" @click.stop="saved.edit(entry, session.server)">
            <AppIcon name="pencil" />
          </button>
          <button class="ib" :title="t('qa.delete')" @click.stop="saved.remove(entry)"><AppIcon name="trash" /></button>
        </span>
      </div>
    </template>
  </PanelLayout>
</template>

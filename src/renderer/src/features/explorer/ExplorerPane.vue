<script setup lang="ts">
// An explorer pane: the toolbar (back, path, filter, search, split, local pane, upload, new, refresh), the boxes
// open under it, the rows, and the status line. The split and local pane buttons are the server tab's to act on.
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { hasPermissions, isShell, serverTarget } from '../servers/server-labels'
import { useSettings } from '../settings/settings-store'
import { columnsStyle } from './columns'
import { explorerHooks } from './explorer-hooks'
import { dragOverPane, dropFiles, dropPaneId, leavePane } from './file-drag'
import { filterActive } from './file-filter'
import { newItem, uploadPicker } from './file-operations'
import FileTable from './FileTable.vue'
import FilterBox from './FilterBox.vue'
import { goBack, refreshPane, setBox, shownEntries, toggleBox, type Pane, type PaneBox } from './pane'
import PathBar from './PathBar.vue'
import SavedPathsBox from './SavedPathsBox.vue'
import SearchBox from './SearchBox.vue'

const props = defineProps<{ pane: Pane; split: boolean; active: boolean; localShown: boolean }>()
const emit = defineEmits<{ focus: []; split: []; local: [] }>()

const settings = useSettings()
const table = ref<InstanceType<typeof FileTable>>()
const ownership = computed(() => hasPermissions(props.pane.server))
const shell = computed(() => isShell(props.pane.server))

const status = computed(() => {
  const { pane } = props
  const shown = shownEntries(pane).length
  const hidden = pane.entries.length - shown
  const parts = [t('ex.items', { n: shown })]
  if (hidden > 0) parts.push(t('filter.count', { n: hidden }))
  if (pane.selection.size) parts.push(t('ex.selected', { n: pane.selection.size }))
  return parts.join(' · ')
})

/** a box closed: the keyboard goes back to the list */
function closeBox(box: PaneBox): void {
  setBox(props.pane, box, false)
  ;(document.querySelector(`[data-pane="${props.pane.id}"] .table`) as HTMLElement | null)?.focus({
    preventScroll: true,
  })
}

function upload(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  void uploadPicker(props.pane, rect.left, rect.bottom + 4)
}
</script>

<template>
  <div
    class="explorer"
    :class="{
      nofs: !ownership,
      loading: pane.loading,
      active: split && active,
      drop: dropPaneId === pane.id,
    }"
    :style="columnsStyle(ownership)"
    :data-pane="pane.id"
    data-testid="explorer"
    @mousedown="emit('focus')"
    @dragover="dragOverPane(pane, $event)"
    @dragleave="leavePane(pane, $event)"
    @drop="dropFiles(pane, $event, pane.path)"
  >
    <div class="toolbar">
      <button class="ib" :title="t('ex.back')" :disabled="!pane.history.length" @click="goBack(pane)">
        <AppIcon name="arrow-left" />
      </button>
      <PathBar :pane="pane" />
      <button
        class="ib js-filter-btn filter-btn"
        :class="{ on: filterActive() }"
        :title="t('filter.title')"
        @click="toggleBox(pane, 'filter')"
      >
        <AppIcon name="filter" />
      </button>
      <button v-if="shell" class="ib js-search-btn" :title="t('ex.search')" @click="toggleBox(pane, 'search')">
        <AppIcon name="search" />
      </button>
      <button class="ib" :class="{ on: split }" :title="t('ex.split')" @click="emit('split')">
        <AppIcon name="split" />
      </button>
      <button
        v-if="settings.settings.showLocalPane"
        class="ib js-local-btn"
        :class="{ on: localShown }"
        :title="t('ex.local')"
        @click="emit('local')"
      >
        <AppIcon name="monitor" />
      </button>
      <button class="ib" :title="t('tb.upload')" @click="upload"><AppIcon name="upload" /></button>
      <button class="ib" :title="t('tb.new_folder')" @click="newItem(pane, 'dir')">
        <AppIcon name="folder-plus" />
      </button>
      <button class="ib" :title="t('tb.new_file')" @click="newItem(pane, 'file')"><AppIcon name="file-plus" /></button>
      <button class="ib" :title="t('tb.refresh')" @click="refreshPane(pane)"><AppIcon name="refresh" /></button>
    </div>
    <SearchBox v-if="pane.boxes.search" :pane="pane" @done="closeBox('search')" />
    <FilterBox v-if="pane.boxes.filter" :pane="pane" @done="closeBox('filter')" />
    <SavedPathsBox v-if="pane.boxes.paths" :pane="pane" @done="closeBox('paths')" />
    <FileTable ref="table" :pane="pane" />
    <div class="status">
      <span>{{ status }}</span>
      <component :is="explorerHooks.statusWidget" v-if="explorerHooks.statusWidget" :pane="pane" />
      <span>{{ serverTarget(pane.server) }}</span>
    </div>
  </div>
</template>

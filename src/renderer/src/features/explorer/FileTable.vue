<script setup lang="ts">
// The rows of a pane (the owner, group and permissions columns are hidden by CSS where a storage has none): sortable and resizable columns, "..", the selection, a second click on the name of the selected
// row to rename it, a double-click to open, drag and drop, and the context menu.
import type { FileEntry } from '@shared/files/types'
import { computed, nextTick, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { fileIcon } from '../../ui/icons'
import { openMenu } from '../../ui/menu/menu'
import { resetColumn, startColumnResize } from './columns'
import { isCut } from './file-clipboard'
import {
  dragOverFolder,
  dropFiles,
  dropKey,
  dropTarget,
  leaveFolder,
  pressRow,
  releaseRow,
  startRowDrag,
} from './file-drag'
import { COLUMNS, dateOf, extOf, joinPath, parentOf, permsOf, sizeOf, typeOf } from './file-format'
import { folderItems, selectionMenu } from './file-menu'
import { openEntry, renameItem } from './file-operations'
import { fullPath, loadPane, shownEntries, sortBy, type Pane } from './pane'
import { applyPendingSelection, clearSelection, clickRow, dropHiddenFromSelection, selectOnly } from './selection'

const props = defineProps<{ pane: Pane }>()

const body = ref<HTMLElement>()
const rows = computed(() => shownEntries(props.pane))
const parent = computed(() => (props.pane.path && props.pane.path !== '/' ? parentOf(props.pane.path) : null))

/** the name pressed while it was the only one selected: the click may rename it */
let renameArmed: string | null = null
let renameTimer: ReturnType<typeof setTimeout> | undefined
const RENAME_DELAY = 550

const iconOf = (entry: FileEntry) => fileIcon(entry, extOf(entry))

function press(entry: FileEntry, event: MouseEvent): void {
  if (event.button !== 0) return
  const plain = !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey
  const onName = !!(event.target as HTMLElement).closest('.nt')
  const alone = props.pane.selection.size === 1 && props.pane.selection.has(entry.name)
  renameArmed = plain && onName && alone ? entry.name : null
  pressRow(props.pane, entry.name)
}

function click(entry: FileEntry, index: number, event: MouseEvent): void {
  clickRow(props.pane, index, event)
  clearTimeout(renameTimer)
  if (renameArmed === entry.name && event.detail === 1)
    renameTimer = setTimeout(() => {
      const { selection } = props.pane
      if (selection.size === 1 && selection.has(entry.name)) void renameItem(props.pane, entry)
    }, RENAME_DELAY)
  renameArmed = null
}

function open(entry: FileEntry): void {
  clearTimeout(renameTimer)
  void openEntry(props.pane, entry)
}

function dragStart(entry: FileEntry, event: DragEvent): void {
  clearTimeout(renameTimer)
  renameArmed = null
  startRowDrag(props.pane, entry.name, event)
}

function contextMenu(event: MouseEvent): void {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-name]')
  const name = row?.dataset.name
  if (!name) {
    clearSelection(props.pane)
    return openMenu(event.clientX, event.clientY, folderItems(props.pane, event.clientX, event.clientY))
  }
  if (!props.pane.selection.has(name))
    selectOnly(
      props.pane,
      rows.value.findIndex(entry => entry.name === name),
    )
  openMenu(event.clientX, event.clientY, selectionMenu(props.pane, event.clientX, event.clientY))
}

function clickOutsideRows(event: MouseEvent): void {
  if (!(event.target as HTMLElement).closest('.row')) clearSelection(props.pane)
}

const folderDrop = (entry: FileEntry) =>
  entry.isDir && dropTarget.value === dropKey(props.pane, joinPath(props.pane.path, entry.name))

function scrollTo(index: number | null): void {
  if (index === null) return
  void nextTick(() => body.value?.querySelectorAll('[data-name]')[index]?.scrollIntoView({ block: 'nearest' }))
}

watch(rows, () => {
  dropHiddenFromSelection(props.pane)
  const index = applyPendingSelection(props.pane)
  if (index !== null)
    void nextTick(() => body.value?.querySelectorAll('[data-name]')[index]?.scrollIntoView({ block: 'center' }))
})
watch(() => props.pane.cursor, scrollTo)
</script>

<template>
  <div class="table" tabindex="-1" @contextmenu.prevent="contextMenu" @click="clickOutsideRows">
    <div class="row head">
      <div v-for="[key, label] in COLUMNS" :key="key" @click="sortBy(pane, key)">
        <span class="hl">{{ t(label) }}</span>
        <span style="display: inline-flex">
          <AppIcon v-if="pane.sort.key === key" :name="pane.sort.dir > 0 ? 'chevron-up' : 'chevron-down'" />
        </span>
        <span
          class="col-rz"
          @click.stop
          @dblclick.stop="resetColumn(key)"
          @mousedown.stop="startColumnResize(key, $event)"
        ></span>
      </div>
    </div>
    <div ref="body">
      <div v-if="pane.error" class="msg err">
        {{ pane.error }}<br /><br />
        <button @click="loadPane(pane, null, { push: false })">{{ t('btn.retry') }}</button>
      </div>
      <template v-else>
        <div
          v-if="parent"
          class="row"
          :class="{ 'drop-into': dropTarget === dropKey(pane, parent) }"
          @dblclick="loadPane(pane, parent, { known: true })"
          @dragover="dragOverFolder(pane, $event, parent)"
          @dragleave="leaveFolder(pane, parent)"
          @drop="dropFiles(pane, $event, parent)"
        >
          <div class="nm">
            <span class="fi ic-up"><AppIcon name="up" /></span><span class="nt">..</span>
          </div>
        </div>
        <div
          v-for="(entry, index) in rows"
          :key="entry.name"
          class="row"
          :class="{ sel: pane.selection.has(entry.name), cut: isCut(pane, entry.name), 'drop-into': folderDrop(entry) }"
          :data-name="entry.name"
          data-testid="file-row"
          draggable="true"
          @mousedown="press(entry, $event)"
          @mouseup="releaseRow(pane)"
          @click="click(entry, index, $event)"
          @dblclick="open(entry)"
          @dragstart="dragStart(entry, $event)"
          @dragover="entry.isDir && dragOverFolder(pane, $event, fullPath(pane, entry))"
          @dragleave="entry.isDir && leaveFolder(pane, fullPath(pane, entry))"
          @drop="entry.isDir && dropFiles(pane, $event, fullPath(pane, entry))"
        >
          <div class="nm">
            <span class="fi" :class="'ic-' + iconOf(entry).kind"><AppIcon :name="iconOf(entry).name" /></span>
            <span class="nt" data-testid="file-name">{{ entry.name }}</span>
          </div>
          <div class="dim">{{ entry.isDir ? '—' : sizeOf(entry.size) }}</div>
          <div class="dim">{{ entry.mtime ? dateOf(entry.mtime) : '—' }}</div>
          <div>{{ entry.owner }}</div>
          <div>{{ entry.group }}</div>
          <div class="mono">{{ permsOf(entry) }}</div>
          <div class="dim">{{ typeOf(entry) }}</div>
          <div class="dim">{{ extOf(entry) }}</div>
        </div>
        <div v-if="!pane.entries.length && pane.path" class="msg" data-testid="explorer-empty">{{ t('ex.empty') }}</div>
        <div v-else-if="!rows.length && pane.path" class="msg">{{ t('filter.all_hidden') }}</div>
      </template>
    </div>
  </div>
</template>

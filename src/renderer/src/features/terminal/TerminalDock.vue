<script setup lang="ts">
// The terminal area: a head (title, search, log, add an SSH or local pane, broadcast, close) and the panes side by
// side, with separators to share the width. Under the explorers it can be resized; in a local terminal tab it fills the tab.
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { startResize } from '../../ui/resize'
import { serverTarget } from '../servers/server-labels'
import {
  closeAllTerminals,
  closeTerminalPane,
  findInTerminal,
  focusTerminal,
  togglePalette,
  localTerminalAvailable,
  openTerminal,
  toggleBroadcast,
  type TerminalDock,
  type TerminalPane,
} from './terminal-dock'
import { showTerminalLog } from './terminal-log'
import TerminalScreen from './TerminalScreen.vue'
import TerminalPalette from './TerminalPalette.vue'
import TerminalSearch from './TerminalSearch.vue'

const props = defineProps<{ dock: TerminalDock; full?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const wrap = ref<HTMLElement>()
const height = ref<number | null>(null)
/** the share of the width of each pane once a separator is dragged */
const grow = ref<number[]>([])
const many = computed(() => props.dock.panes.length > 1)

const title = computed(() =>
  props.dock.server ? `${t('term.title')} — ${serverTarget(props.dock.server)}` : t('lterm.title'),
)

const paneLabel = (pane: TerminalPane) =>
  pane.kind === 'local' || !props.dock.server
    ? t('lterm.title') + (pane.shell ? ' · ' + pane.shell : '')
    : serverTarget(props.dock.server)

function resizeHeight(event: MouseEvent): void {
  const main = wrap.value?.parentElement
  startResize(event, {
    axis: 'y',
    dir: -1,
    min: 120,
    max: () => (main?.offsetHeight ?? 400) - 160,
    get: () => wrap.value?.offsetHeight ?? 300,
    set: size => (height.value = size),
  })
}

/** a separator moves the border between its two neighbours */
function resizeWidth(event: MouseEvent, index: number): void {
  const elements = [...(wrap.value?.querySelectorAll<HTMLElement>('.term-pane') ?? [])]
  const [left, right] = [elements[index - 1], elements[index]]
  if (!left || !right) return
  grow.value = elements.map(element => element.offsetWidth)
  const total = left.offsetWidth + right.offsetWidth
  startResize(event, {
    min: 140,
    max: total - 140,
    get: () => left.offsetWidth,
    set: size => {
      const next = [...grow.value]
      next[index - 1] = size
      next[index] = total - size
      grow.value = next
    },
  })
}

/** the palette of the focused pane */
function palette(): void {
  const pane = props.dock.focused ?? props.dock.panes[0]
  if (pane) togglePalette(pane, true)
}

/** the search of the focused pane */
function search(): void {
  const pane = props.dock.focused ?? props.dock.panes[0]
  if (pane) findInTerminal(pane)
}

function close(): void {
  if (props.full) emit('close')
  else closeAllTerminals(props.dock)
}

function closePane(pane: TerminalPane): void {
  closeTerminalPane(props.dock, pane)
  grow.value = []
  if (!props.dock.panes.length && props.full) emit('close')
}
</script>

<template>
  <div
    v-show="dock.panes.length"
    ref="wrap"
    class="term-wrap"
    :class="{ full, broadcast: dock.broadcast }"
    :style="height && !full ? { height: height + 'px' } : undefined"
  >
    <div v-if="!full" class="splitter" @mousedown="resizeHeight"></div>
    <div class="term-head">
      <span class="term-title">{{ title }}</span>
      <span class="term-tools">
        <button class="ib" :title="t('term.search')" :aria-label="t('term.search')" @click="search">
          <AppIcon name="search" />
        </button>
        <button
          class="ib"
          :title="t('palette.title')"
          :aria-label="t('palette.title')"
          data-testid="term-palette"
          @mousedown.prevent
          @click="palette"
        >
          <AppIcon name="clock" />
        </button>
        <button
          v-if="dock.server"
          class="ib"
          :title="t('termlog.open')"
          :aria-label="t('termlog.open')"
          data-testid="term-log"
          @click="showTerminalLog(dock)"
        >
          <AppIcon name="notebook" />
        </button>
        <span class="term-tools-sep"></span>
        <button
          v-if="dock.server"
          class="ib"
          :title="t('term.split_ssh')"
          @click="openTerminal(dock, { kind: 'ssh', split: true })"
        >
          <AppIcon name="term-add" />
        </button>
        <button
          v-if="localTerminalAvailable"
          class="ib"
          :title="t('term.split_local')"
          @click="openTerminal(dock, { kind: 'local', split: true })"
        >
          <AppIcon name="split-local" />
        </button>
        <button
          v-if="many"
          class="ib"
          :class="{ on: dock.broadcast }"
          :title="t(dock.broadcast ? 'term.broadcast_off' : 'term.broadcast_on')"
          @click="toggleBroadcast(dock)"
        >
          <AppIcon name="broadcast" />
        </button>
        <button class="ib" :title="t(full ? 'kb.close_tab' : 'term.close')" @click="close">
          <AppIcon name="x" />
        </button>
      </span>
    </div>
    <div class="term-body">
      <template v-for="(pane, index) in dock.panes" :key="pane.key">
        <div v-if="index > 0" class="term-sep" @mousedown="resizeWidth($event, index)"></div>
        <div
          class="term-pane"
          :class="{ focused: many && pane === dock.focused }"
          :style="grow[index] ? { flexGrow: grow[index] } : undefined"
          @mousedown="focusTerminal(dock, pane)"
        >
          <div v-show="many" class="term-pane-head">
            <span class="term-pane-label">{{ paneLabel(pane) }}</span>
            <button class="ib" :title="t('term.close_pane')" @click="closePane(pane)"><AppIcon name="x" /></button>
          </div>
          <TerminalSearch v-if="pane.searching" :pane="pane" :class="{ 'under-head': many }" />
          <TerminalPalette v-if="pane.palette" :dock="dock" :pane="pane" :class="{ 'under-head': many }" />
          <TerminalScreen :dock="dock" :pane="pane" />
        </div>
      </template>
    </div>
  </div>
</template>

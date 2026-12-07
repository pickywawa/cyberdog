<script setup lang="ts">
// The command palette of a terminal pane (⌘K / Ctrl+Shift+K, or its button): the quick actions of the server as
// snippets, then the commands already run on it, filtered by what is typed. Enter types the command in the terminal
// without running it, ⌘/Ctrl+Enter runs it, Escape gives the keyboard back to the shell.
import type { QuickAction } from '@shared/servers/types'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import { useQuickActions } from '../actions/actions-store'
import { actionFor } from '../actions/launch'
import { clearHistory, historyOf, matching } from './command-history'
import { historyKey, insertInTerminal, togglePalette, type TerminalDock, type TerminalPane } from './terminal-dock'

const props = defineProps<{ dock: TerminalDock; pane: TerminalPane }>()

interface PaletteItem {
  key: string
  kind: 'snippet' | 'history'
  label: string
  text: string
}

const input = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
const query = ref('')
const index = ref(0)
const key = historyKey(props.dock, props.pane)
const history = ref(historyOf(key))
const actions = useQuickActions()

/** the quick actions of this server (none for this computer: they run on servers) */
const snippets = computed<PaletteItem[]>(() => {
  const server = props.dock.server
  if (!server || props.pane.kind === 'local') return []
  return actions.actions
    .filter((action: QuickAction) => actionFor(action, server) && action.script.trim())
    .map(action => ({
      key: 's:' + action.id,
      kind: 'snippet' as const,
      label: action.name,
      text: action.script.trim(),
    }))
})

const items = computed<PaletteItem[]>(() =>
  matching(
    [
      ...snippets.value,
      ...history.value.map(command => ({ key: 'h:' + command, kind: 'history' as const, label: '', text: command })),
    ],
    query.value,
  ),
)

watch(items, () => (index.value = 0))

/** the first line of a snippet, and how many lines follow */
const preview = (item: PaletteItem): string => {
  const lines = item.text.split('\n')
  return lines.length > 1 ? `${lines[0]} … (+${lines.length - 1})` : item.text
}

function choose(item: PaletteItem | undefined, run: boolean): void {
  if (item) insertInTerminal(props.pane, item.text, run)
}

async function move(step: number): Promise<void> {
  const count = items.value.length
  if (!count) return
  index.value = (index.value + step + count) % count
  await nextTick()
  list.value?.querySelector('.term-palette-item.active')?.scrollIntoView({ block: 'nearest' })
}

function keydown(event: KeyboardEvent): void {
  const keys: Record<string, () => void> = {
    Escape: () => togglePalette(props.pane, false),
    ArrowDown: () => void move(1),
    ArrowUp: () => void move(-1),
    Enter: () => choose(items.value[index.value], event.metaKey || event.ctrlKey),
  }
  const action = keys[event.key]
  if (!action) return
  event.preventDefault()
  event.stopPropagation()
  action()
}

function clear(): void {
  clearHistory(key)
  history.value = []
  input.value?.focus()
}

onMounted(() => input.value?.focus())
</script>

<template>
  <div class="term-palette" role="dialog" :aria-label="t('palette.title')" @mousedown.stop>
    <div class="term-palette-head">
      <AppIcon name="search" />
      <input
        ref="input"
        v-model="query"
        type="text"
        spellcheck="false"
        :placeholder="t('palette.placeholder')"
        :aria-label="t('palette.title')"
        @keydown="keydown"
        @blur="togglePalette(pane, false)"
      />
    </div>
    <div ref="list" class="term-palette-list" role="listbox">
      <div
        v-for="(item, position) in items"
        :key="item.key"
        class="term-palette-item"
        :class="{ active: position === index }"
        role="option"
        :aria-selected="position === index"
        :title="item.text"
        @mousemove="index = position"
        @mousedown.prevent="choose(item, $event.metaKey || $event.ctrlKey)"
      >
        <AppIcon :name="item.kind === 'snippet' ? 'zap' : 'clock'" />
        <span v-if="item.label" class="term-palette-label">{{ item.label }}</span>
        <code>{{ preview(item) }}</code>
      </div>
      <div v-if="!items.length" class="term-palette-empty">
        {{ query ? t('palette.none') : t('palette.empty') }}
      </div>
    </div>
    <div class="term-palette-foot">
      <span>{{ t('palette.hint', { mod: api.platform === 'darwin' ? '⌘' : 'Ctrl' }) }}</span>
      <button v-if="history.length" type="button" class="link" @mousedown.prevent="clear">
        {{ t('palette.clear') }}
      </button>
    </div>
  </div>
</template>

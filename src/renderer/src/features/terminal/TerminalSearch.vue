<script setup lang="ts">
// The search bar of a terminal pane (⌘F / Ctrl+Shift+F, or the 🔍 of the terminal head): finds in what the terminal
// keeps (Settings › Terminal), highlights every match as it is typed, Enter / Shift+Enter go to the next / previous one
// and Escape gives the keyboard back to the shell.
import type { ISearchOptions } from '@xterm/addon-search'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { closeTerminalSearch, type TerminalPane } from './terminal-dock'

const props = defineProps<{ pane: TerminalPane }>()

const input = ref<HTMLInputElement>()
const query = ref('')
const options = reactive({ caseSensitive: false, regex: false, wholeWord: false })
const result = reactive({ index: -1, count: 0 })
const invalid = ref(false)

/** the colours of the matches: the accent of the theme */
function decorations(): ISearchOptions['decorations'] {
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  const color = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#f0c674'
  return {
    matchBackground: color + '40',
    matchBorder: color + '80',
    matchOverviewRuler: color,
    activeMatchBackground: color + 'a0',
    activeMatchBorder: color,
    activeMatchColorOverviewRuler: color,
  }
}

function find(backwards = false, incremental = false): void {
  const { search } = props.pane
  invalid.value = false
  if (!query.value) {
    search.clearDecorations()
    Object.assign(result, { index: -1, count: 0 })
    return
  }
  try {
    const found = { ...options, incremental, decorations: decorations() }
    if (backwards) search.findPrevious(query.value, found)
    else search.findNext(query.value, found)
  } catch {
    // an expression that is not finished yet
    invalid.value = true
  }
}

const counter = computed(() => {
  if (!query.value) return ''
  if (invalid.value) return t('term.search_invalid')
  if (!result.count) return t('term.search_none')
  return result.index >= 0 ? `${result.index + 1}/${result.count}` : `${result.count}`
})

function keydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeTerminalSearch(props.pane)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    find(event.shiftKey)
  }
}

/** opened (again): the selection of the terminal becomes the text to find */
async function focusInput(): Promise<void> {
  const selected = props.pane.term.getSelection()
  if (selected && !selected.includes('\n')) query.value = selected
  await nextTick()
  input.value?.focus()
  input.value?.select()
}

const changed = props.pane.search.onDidChangeResults(({ resultIndex, resultCount }) =>
  Object.assign(result, { index: resultIndex, count: resultCount }),
)

watch(query, () => find(false, true))
watch(options, () => find(false, true))
watch(
  () => props.pane.findAsked,
  () => void focusInput(),
)

onMounted(() => void focusInput())
onBeforeUnmount(() => changed.dispose())

const toggles = [
  { key: 'caseSensitive', label: 'Aa', title: 'term.search_case' },
  { key: 'wholeWord', label: 'ab', title: 'term.search_word' },
  { key: 'regex', label: '.*', title: 'term.search_regex' },
] as const
</script>

<template>
  <div class="term-search" @mousedown.stop>
    <input
      ref="input"
      v-model="query"
      type="text"
      spellcheck="false"
      :placeholder="t('term.search_ph')"
      :aria-label="t('term.search')"
      :class="{ invalid }"
      @keydown="keydown"
    />
    <span class="term-search-count" :class="{ none: query && !result.count }">{{ counter }}</span>
    <button
      v-for="toggle in toggles"
      :key="toggle.key"
      type="button"
      class="term-search-opt"
      :class="{ on: options[toggle.key] }"
      :title="t(toggle.title)"
      :aria-pressed="options[toggle.key]"
      @click="options[toggle.key] = !options[toggle.key]"
    >
      {{ toggle.label }}
    </button>
    <button type="button" class="ib" :title="t('term.search_prev')" :disabled="!result.count" @click="find(true)">
      <AppIcon name="chevron-up" />
    </button>
    <button type="button" class="ib" :title="t('term.search_next')" :disabled="!result.count" @click="find()">
      <AppIcon name="chevron-down" />
    </button>
    <button type="button" class="ib" :title="t('term.search_close')" @click="closeTerminalSearch(pane)">
      <AppIcon name="x" />
    </button>
  </div>
</template>

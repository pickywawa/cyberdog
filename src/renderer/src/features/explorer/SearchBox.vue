<script setup lang="ts">
// Search by name on an SSH server, in the folder shown or everywhere; a result opens its folder and selects it.
import type { SearchHit } from '@shared/files/types'
import { nextTick, onMounted, reactive, ref, watch } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import { errorText } from '../../ui/errors'
import { fileIcon } from '../../ui/icons'
import { connectionId } from './connection'
import { baseName, extOf, parentOf } from './file-format'
import { revealPath, type Pane } from './pane'

const props = defineProps<{ pane: Pane }>()
const emit = defineEmits<{ done: [] }>()

type Scope = 'here' | 'all'
const search = reactive({
  query: '',
  scope: 'here' as Scope,
  state: 'hint' as 'hint' | 'loading' | 'done' | 'error',
  results: [] as SearchHit[],
  active: 0,
  error: '',
})
const input = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
let sequence = 0
let timer: ReturnType<typeof setTimeout> | undefined

async function run(): Promise<void> {
  const query = search.query.trim()
  const current = ++sequence
  if (!query) return void (search.state = 'hint')
  search.state = 'loading'
  try {
    const id = await connectionId(props.pane.connection)
    const results = await api.invoke('search:find', id, props.pane.path, query, search.scope)
    if (current === sequence) Object.assign(search, { results, state: 'done', active: 0 })
  } catch (error) {
    if (current === sequence) Object.assign(search, { results: [], state: 'error', error: errorText(error) })
  }
}

function typed(): void {
  clearTimeout(timer)
  timer = setTimeout(run, 250)
}

function setScope(scope: Scope): void {
  search.scope = scope
  input.value?.focus()
  void run()
}

/** the folder of the result, with the result selected */
function reveal(hit: SearchHit): void {
  emit('done')
  void revealPath(props.pane, hit.path)
}

function step(delta: number): void {
  const count = search.results.length
  if (!count) return
  search.active = (search.active + delta + count) % count
  void nextTick(() => list.value?.querySelector('.active')?.scrollIntoView({ block: 'nearest' }))
}

function keydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('done')
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    step(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Enter') {
    const hit = search.results[search.active]
    if (hit) reveal(hit)
  }
}

const hitIcon = (hit: SearchHit) =>
  fileIcon({ isDir: hit.isDir, isLink: false }, extOf({ name: hit.path, isDir: hit.isDir }))
const hitFolder = (hit: SearchHit) => (hit.path.lastIndexOf('/') > 0 ? parentOf(hit.path) : '/')

onMounted(() => {
  input.value?.focus()
  input.value?.select()
  void run()
})
watch(() => props.pane.path, run)
</script>

<template>
  <div class="searchbox">
    <div class="srow">
      <AppIcon name="search" />
      <input
        ref="input"
        v-model="search.query"
        spellcheck="false"
        :placeholder="t('search.placeholder')"
        @input="typed"
        @keydown="keydown"
      />
    </div>
    <div class="chips">
      <button
        v-for="scope in ['here', 'all'] as const"
        :key="scope"
        class="chip"
        :class="{ on: search.scope === scope }"
        @click="setScope(scope)"
      >
        {{ t('search.' + scope) }}
      </button>
    </div>
    <div ref="list" class="sresults">
      <div v-if="search.state === 'hint'" class="msg small">{{ t('search.hint') }}</div>
      <div v-else-if="search.state === 'loading'" class="msg small">{{ t('search.searching') }}</div>
      <div v-else-if="search.state === 'error'" class="msg small err">{{ search.error }}</div>
      <div v-else-if="!search.results.length" class="msg small">{{ t('search.none') }}</div>
      <template v-else>
        <div
          v-for="(hit, index) in search.results"
          :key="hit.path"
          class="sr"
          :class="{ active: index === search.active }"
          @click="reveal(hit)"
        >
          <span class="fi" :class="'ic-' + hitIcon(hit).kind"><AppIcon :name="hitIcon(hit).name" /></span>
          <span class="sn">{{ baseName(hit.path) }}</span>
          <span class="sp">{{ hitFolder(hit) }}</span>
        </div>
      </template>
    </div>
  </div>
</template>

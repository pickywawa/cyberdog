<script setup lang="ts">
// The transfers of a pane, in its status line: the one that matters most with its progress; hovered or focused, the
// list by tab (queue, failed, done) with the actions of the tab. The tab picked stays; otherwise the first with
// something in it is shown.
import type { TransferView } from '@shared/transfers/types'
import { computed, onBeforeUnmount, ref } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { Pane } from '../explorer/pane'
import {
  headlineOf,
  isUpload,
  percentOf,
  statusText,
  summaryText,
  tabOf,
  TABS,
  type TransferTab,
} from './transfer-format'
import TransferRow from './TransferRow.vue'
import { clearJobs, jobsOf, pauseAll, retryFailed, startAll } from './transfers-store'

const props = defineProps<{ pane: Pane }>()

const widget = ref<HTMLElement>()
const summary = ref<HTMLButtonElement>()
const expanded = ref(false)
const picked = ref<TransferTab | null>(null)
/** the timing of running transfers moves on */
const now = ref(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 1000)
onBeforeUnmount(() => clearInterval(timer))

const jobs = computed(() => jobsOf(props.pane.connection.id, props.pane.server.id))
const headline = computed(() => headlineOf(jobs.value))
const groups = computed(() => {
  const out: Record<TransferTab, TransferView[]> = { queue: [], failed: [], done: [] }
  jobs.value.forEach(job => out[tabOf(job)].push(job))
  return out
})
const current = computed<TransferTab>(() => {
  if (picked.value) return picked.value
  return TABS.find(tab => groups.value[tab].length) ?? 'queue'
})
const shown = computed(() => groups.value[current.value])
const anyPaused = computed(() => groups.value.queue.some(job => job.state === 'paused'))
const anyActive = computed(() => groups.value.queue.some(job => job.state !== 'paused'))
const anyResumable = computed(() => groups.value.failed.some(job => job.resumable))

function leave(): void {
  if (!widget.value?.contains(document.activeElement)) expanded.value = false
}

function focusOut(event: FocusEvent): void {
  if (!widget.value?.contains(event.relatedTarget as Node | null)) expanded.value = false
}

function escape(): void {
  summary.value?.focus()
  expanded.value = false
}
</script>

<template>
  <div
    v-if="headline"
    ref="widget"
    class="transfer-widget"
    :class="{ expanded }"
    @mouseenter="expanded = true"
    @mouseleave="leave"
    @focusin="expanded = true"
    @focusout="focusOut"
    @keydown.escape="escape"
  >
    <button
      ref="summary"
      class="transfer-summary"
      :class="{ asking: headline.asking }"
      :aria-expanded="expanded"
      :title="statusText(headline, { now, t, lang: language() })"
      @click="expanded = !expanded"
    >
      <span><AppIcon :name="isUpload(headline) ? 'upload' : 'download'" /></span>
      <span class="transfer-name">{{ headline.name }}</span>
      <span>{{ summaryText(headline, jobs, t) }}</span>
      <progress max="100" :value="percentOf(headline)"></progress>
    </button>
    <div class="transfer-popover" role="region" :aria-label="t('transfer.title')">
      <div class="transfer-heading">
        <b>{{ t('transfer.title') }}</b>
        <span class="transfer-actions">
          <template v-if="current === 'queue'">
            <button v-if="anyPaused" type="button" class="chip" @click="startAll">{{ t('transfer.start_all') }}</button>
            <button v-if="anyActive" type="button" class="chip" @click="pauseAll(groups.queue)">
              {{ t('transfer.pause_all') }}
            </button>
          </template>
          <template v-else>
            <button v-if="current === 'failed' && anyResumable" type="button" class="chip" @click="retryFailed">
              {{ t('transfer.retry_all') }}
            </button>
            <button type="button" class="chip" @click="clearJobs(shown)">{{ t('transfer.clear') }}</button>
          </template>
        </span>
      </div>
      <div class="transfer-tabs" role="tablist">
        <button
          v-for="tab in TABS"
          :key="tab"
          type="button"
          role="tab"
          class="chip"
          :class="{ on: tab === current }"
          :aria-selected="tab === current"
          :data-tab="tab"
          @click="picked = tab"
        >
          {{ t('transfer.tab_' + tab) }} {{ groups[tab].length }}
        </button>
      </div>
      <div class="transfer-list">
        <TransferRow v-for="job in shown" :key="job.id" :job="job" :now="now" />
        <small v-if="!shown.length" class="dim transfer-empty">{{ t('transfer.none') }}</small>
      </div>
    </div>
  </div>
</template>

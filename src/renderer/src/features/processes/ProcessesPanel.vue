<script setup lang="ts">
// The processes panel: the machine (CPU, memory, count), the search, the grouping, the sort and the filters, the
// list (groups opened on demand) and the process selected.
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { t } from '../../i18n'
import { processTools } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import { sizeOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import {
  FILTERS,
  MODES,
  percentText,
  shownGroups,
  shownProcesses,
  SORTS,
  type ProcessMode,
  type ProcessSort,
} from './process-list'
import ProcessDetail from './ProcessDetail.vue'
import ProcessRow from './ProcessRow.vue'
import {
  leaveProcesses,
  pollProcesses,
  processesOf,
  selectedProcess,
  selectProcess,
  setListSettings,
  toggleGroup,
} from './processes-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = processesOf(props.session)
usePoll(
  () => props.active,
  5000,
  () => pollProcesses(props.session),
)
onBeforeUnmount(() => leaveProcesses(props.session))
// the details asked before the panel was closed were dropped
onMounted(() => {
  const process = selectedProcess(state)
  if (process && !state.details && !state.detailError) void selectProcess(props.session, process)
})

const p = (key: string): string => t('proc.' + key)
const options = computed(() => ({ query: state.query, filter: state.filter, sort: state.sort }))
const summary = computed(() => {
  const snapshot = state.snapshot
  if (!snapshot) return []
  return [
    [p('cpu'), percentText(snapshot.cpu)],
    [p('memory'), `${sizeOf(snapshot.memUsed)} / ${sizeOf(snapshot.memTotal)}`],
    [p('count'), String(snapshot.list.length)],
  ]
})
const individual = computed(() =>
  state.snapshot && state.mode === 'individual' ? shownProcesses(state.snapshot.list, options.value) : [],
)
const groups = computed(() => {
  if (!state.snapshot || state.mode === 'individual') return []
  return shownGroups(processTools.group(state.snapshot.list, state.mode), options.value)
})
const selected = computed(() => selectedProcess(state))
const isOpen = (name: string): boolean => !!state.query || state.expanded.has(state.mode + ':' + name)
const onToggle = (name: string, event: Event): void =>
  toggleGroup(props.session, state.mode + ':' + name, (event.target as HTMLDetailsElement).open)

// a process gone from the list: its logs stop
watch(selected, process => {
  if (!process && state.log) leaveProcesses(props.session)
})

const value = (event: Event): string => (event.target as HTMLInputElement | HTMLSelectElement).value
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="pollProcesses(session)"><AppIcon name="refresh" /></button>
    </template>
    <div class="tiles proc-summary">
      <div v-for="[label, figure] in summary" :key="label" class="tile-s">
        <small>{{ label }}</small><b>{{ figure }}</b>
      </div>
    </div>
    <div class="svc-tools">
      <input
        class="s-filter"
        :placeholder="p('search')"
        :value="state.query"
        @input="setListSettings(session, { query: value($event) })"
      />
      <div class="proc-controls">
        <select
          class="lsel"
          :aria-label="p('group')"
          :value="state.mode"
          @change="setListSettings(session, { mode: value($event) as ProcessMode })"
        >
          <option v-for="mode in MODES" :key="mode" :value="mode">{{ p(mode) }}</option>
        </select>
        <select
          class="lsel"
          :aria-label="p('sort')"
          :value="state.sort"
          @change="setListSettings(session, { sort: value($event) as ProcessSort })"
        >
          <option v-for="sort in SORTS" :key="sort" :value="sort">{{ p(sort) }}</option>
        </select>
      </div>
      <div class="chips">
        <button
          v-for="filter in FILTERS"
          :key="filter"
          class="chip"
          :class="{ on: state.filter === filter }"
          @click="setListSettings(session, { filter })"
        >
          {{ p(filter) }}
        </button>
      </div>
    </div>
    <div class="dim proc-note" :class="{ err: state.error }" role="status">
      {{ state.error || (state.snapshot ? p('observing') : t('dash.checking')) }}
    </div>
    <div v-if="state.snapshot" class="proc-list">
      <ProcessRow v-for="process in individual" :key="process.pid" :session="session" :process="process" />
      <details
        v-for="group in groups"
        :key="state.mode + group.name"
        class="proc-group"
        :open="isOpen(group.name)"
        @toggle="onToggle(group.name, $event)"
      >
        <summary>
          <b>{{ group.name }}</b>
          <span class="dim">
            {{ group.list.length }} · {{ group.measured ? group.cpu.toFixed(1) + '%' : '—' }} · {{ sizeOf(group.rss) }}
          </span>
          <span v-if="group.alerts" class="mchip lv-warn">⚠ {{ group.alerts }}</span>
        </summary>
        <template v-if="isOpen(group.name)">
          <ProcessRow v-for="process in group.list" :key="process.pid" :session="session" :process="process" />
        </template>
      </details>
      <div v-if="!individual.length && !groups.length" class="msg small">{{ p('none') }}</div>
    </div>
    <ProcessDetail v-if="selected" :session="session" :process="selected" />
    <div v-else-if="state.selected" class="proc-detail">
      <div class="msg small">{{ p('exited') }}</div>
    </div>
  </PanelLayout>
</template>

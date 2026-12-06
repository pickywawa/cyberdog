<script setup lang="ts">
// The scheduled tasks panel: counts and the next run, search and filters, the task selected (or the editor), the
// list, and the server's time zone.
import type { CronEntry } from '@shared/ops/types'
import { computed, onBeforeUnmount } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { openMenu, type MenuEntry } from '../../ui/menu/menu'
import { copyText } from '../explorer/file-operations'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import { countOf, nextText, relativeTime, SCHEDULE_FILTERS, shownItems, type ScheduleItem } from './schedule-items'
import ScheduleDetail from './ScheduleDetail.vue'
import ScheduleEditor from './ScheduleEditor.vue'
import {
  deleteSchedule,
  itemsOf,
  leaveSchedules,
  pollSchedules,
  runSchedule,
  schedulesOf,
  selectSchedule,
  setScheduleFilter,
  startEditing,
  toggleSchedule,
  wallNow,
} from './schedules-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = schedulesOf(props.session)
usePoll(
  () => props.active,
  30000,
  () => pollSchedules(props.session),
)
onBeforeUnmount(() => leaveSchedules(props.session))

const ct = (key: string, vars?: Record<string, unknown>): string => t('cron.' + key, vars)
const items = computed(() => itemsOf(state))
const now = computed(() => wallNow(state))
const shown = computed(() => shownItems(items.value, state.filter, state.query))
const selected = computed(() => items.value.find(item => item.id === state.selected))

const summary = computed(() => {
  const snapshot = state.snapshot
  if (!snapshot) return []
  const soonest = items.value.filter(item => item.next).sort((a, b) => (a.next ?? 0) - (b.next ?? 0))[0]
  return [
    [ct('count_cron'), String(countOf(items.value, 'cron'))],
    [ct('count_timers'), String(snapshot.timers.length)],
    [ct('next'), soonest?.next ? relativeTime(soonest.next, now.value, t) : '—'],
  ]
})
const note = computed(() => {
  const snapshot = state.snapshot
  if (!snapshot) return ''
  return [state.error, ct('timezone', { tz: snapshot.tz }), snapshot.cron.available ? '' : ct('no_crontab')]
    .filter(Boolean)
    .join(' · ')
})
const chipLabel = (filter: (typeof SCHEDULE_FILTERS)[number]): string =>
  state.snapshot ? `${ct(filter)} ${countOf(items.value, filter)}` : ct(filter)

function dotLevel(item: ScheduleItem): string {
  if (item.failed) return 'crit'
  return item.disabled ? 'idle' : 'ok'
}

function subtitle(item: ScheduleItem): string {
  let owner = item.editable ? '' : (item.origin as CronEntry).user
  if (item.kind === 'timer') owner = 'systemd'
  return [item.desc, owner].filter(Boolean).join(' · ')
}

function menu(event: MouseEvent, item: ScheduleItem): void {
  const { session } = props
  const entry = item.editable ? (item.origin as CronEntry) : null
  const items: MenuEntry[] = [
    { label: ct('details'), icon: 'info', run: () => selectSchedule(session, item) },
    { label: ct('run'), icon: 'play', run: () => void runSchedule(session, item) },
  ]
  if (entry) {
    items.push({ label: ct('edit'), icon: 'pencil', run: () => startEditing(session, entry) })
    const toggle = ct(item.disabled ? 'enable' : 'disable')
    items.push({
      label: toggle,
      icon: item.disabled ? 'play' : 'pause',
      run: () => void toggleSchedule(session, entry),
    })
  }
  if (item.command) items.push({ label: ct('copy'), icon: 'copy', run: () => copyText(item.command) })
  if (entry)
    items.push('-', { label: ct('delete'), icon: 'trash', danger: true, run: () => void deleteSchedule(session, item) })
  openMenu(event.clientX, event.clientY, items)
}

const onQuery = (event: Event): void =>
  setScheduleFilter(props.session, { query: (event.target as HTMLInputElement).value })
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="ct('new')" @click="startEditing(session, null)"><AppIcon name="plus" /></button>
      <button class="ib" :title="t('tb.refresh')" @click="pollSchedules(session)"><AppIcon name="refresh" /></button>
    </template>
    <div class="tiles proc-summary">
      <div v-for="[label, figure] in summary" :key="label" class="tile-s">
        <small>{{ label }}</small><b>{{ figure }}</b>
      </div>
    </div>
    <div class="svc-tools">
      <input class="s-filter" spellcheck="false" :placeholder="ct('search')" :value="state.query" @input="onQuery" />
      <div class="chips">
        <button
          v-for="filter in SCHEDULE_FILTERS"
          :key="filter"
          class="chip"
          :class="{ on: state.filter === filter }"
          @click="setScheduleFilter(session, { filter })"
        >
          {{ chipLabel(filter) }}
        </button>
      </div>
    </div>
    <ScheduleEditor v-if="state.editing" :key="state.editing.entry?.id ?? 'new'" :session="session" />
    <ScheduleDetail v-else-if="selected" :session="session" :item="selected" />
    <div v-else-if="state.selected" class="proc-detail">
      <div class="msg small">{{ ct('gone') }}</div>
    </div>
    <div class="proc-list sched-list">
      <div v-if="!state.snapshot" class="msg small" :class="{ err: state.error }">
        {{ state.error || t('dash.checking') }}
      </div>
      <div v-else-if="!shown.length" class="msg small">{{ ct(items.length ? 'no_match' : 'none') }}</div>
      <div
        v-for="item in shown"
        :key="item.id"
        class="proc-row"
        :class="{ selected: state.selected === item.id, 'sched-off': item.disabled }"
        @contextmenu.prevent="menu($event, item)"
      >
        <span class="dot" :class="'lv-' + dotLevel(item)"></span>
        <button class="proc-main" :title="item.command" @click="selectSchedule(session, item)">
          <b>{{ item.title }}</b>
          <small class="dim">{{ subtitle(item) }}</small>
          <small v-if="item.failed" class="lv-warn">
            {{ ct('result_failed', { result: (item.origin as { result?: string }).result }) }}
          </small>
        </button>
        <span class="proc-metrics">{{ nextText(item, now, t) }}</span>
      </div>
    </div>
    <div class="dim proc-note" :class="{ err: state.error }">{{ note }}</div>
  </PanelLayout>
</template>

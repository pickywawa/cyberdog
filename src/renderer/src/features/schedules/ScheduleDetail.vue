<script setup lang="ts">
// The task selected: what it runs, when (its next runs), where it is written, its state, what to do with it, the
// output of its last run now, and its logs.
import type { CronEntry, SystemdTimer } from '@shared/ops/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import { scheduleTools } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import { copyText } from '../explorer/file-operations'
import { LogViewer } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { relativeTime, wallDate, type ScheduleItem } from './schedule-items'
import {
  closeSchedule,
  deleteSchedule,
  runSchedule,
  schedulesOf,
  showScheduleLogs,
  startEditing,
  timerAction,
  toggleSchedule,
  wallNow,
} from './schedules-state'

const props = defineProps<{ session: ServerSession; item: ScheduleItem }>()

const state = schedulesOf(props.session)
const ct = (key: string, vars?: Record<string, unknown>): string => t('cron.' + key, vars)
const timer = computed(() => (props.item.kind === 'timer' ? (props.item.origin as SystemdTimer) : null))
const entry = computed(() => (props.item.editable ? (props.item.origin as CronEntry) : null))
const now = computed(() => wallNow(state))
const when = (ms: number): string => `${wallDate(ms, language())} (${relativeTime(ms, now.value, t)})`

const command = computed(() => {
  const value = timer.value
  return value ? [value.name + ' → ' + value.unit, value.fragment].filter(Boolean).join('\n') : props.item.command
})

function nextRuns(): string {
  const { item } = props
  if (item.disabled) return ct('disabled')
  if (item.schedule?.reboot) return ct('at_boot')
  let runs = item.next ? [item.next] : []
  if (item.schedule) runs = scheduleTools.nextRuns(item.schedule, now.value, 5)
  return runs.length ? runs.map(when).join('\n') : '—'
}

function timerRows(value: SystemdTimer): string[][] {
  const state = `${value.active} · ${value.enabled}${value.persistent ? ' · Persistent' : ''}`
  let result = value.result ? ct('result_ok') : ''
  if (props.item.failed) result = ct('result_failed', { result: value.result })
  const last = props.item.last ? `${relativeTime(props.item.last, now.value, t)} · ${result}` : ct('never')
  return [
    [ct('state'), state],
    [ct('last'), last],
  ]
}

const rows = computed(() => {
  const { item } = props
  const origin = item.origin as Partial<CronEntry & { period: string }>
  const schedule = timer.value?.schedule || origin.schedule || ct('periodic', { dir: `/etc/cron.${origin.period}` })
  return [
    [ct('schedule'), schedule || '—'],
    [ct('when'), item.desc],
    [ct('where'), item.where],
    ...(timer.value ? timerRows(timer.value) : []),
    [ct('next_runs'), nextRuns()],
  ]
})

const logUnit = computed(() => timer.value?.unit || state.snapshot?.cronService || '')
const running = computed(() => state.run?.id === props.item.id && state.run.running)
const finished = computed(() => (state.run?.id === props.item.id && !state.run.running ? state.run : null))
</script>

<template>
  <div class="proc-detail">
    <div class="proc-detail-head">
      <b>{{ item.title }}</b>
      <button class="ib" :title="t('panel.close')" @click="closeSchedule(session)"><AppIcon name="x" /></button>
    </div>
    <pre class="proc-command">{{ command }}</pre>
    <div class="kvtable">
      <div v-for="[key, value] in rows" :key="key" class="kvrow">
        <span class="k">{{ key }}</span><span class="v sched-v">{{ value }}</span>
      </div>
    </div>
    <div class="chips">
      <button class="chip" :disabled="running" @click="runSchedule(session, item)">
        {{ ct(running ? 'running' : 'run') }}
      </button>
      <template v-if="entry">
        <button class="chip" @click="startEditing(session, entry)">{{ ct('edit') }}</button>
        <button class="chip" @click="toggleSchedule(session, entry)">
          {{ ct(item.disabled ? 'enable' : 'disable') }}
        </button>
        <button class="chip danger" @click="deleteSchedule(session, item)">{{ ct('delete') }}</button>
      </template>
      <button
        v-if="timer"
        class="chip"
        @click="timerAction(session, timer, timer.enabled === 'enabled' ? 'disable' : 'enable')"
      >
        {{ ct(timer.enabled === 'enabled' ? 'disable' : 'enable') }}
      </button>
      <button v-if="logUnit" class="chip" @click="showScheduleLogs(session, logUnit)">{{ ct('logs') }}</button>
      <button v-if="item.command" class="chip" @click="copyText(item.command, ct('copied'))">{{ ct('copy') }}</button>
    </div>
    <p v-if="!item.editable && item.kind === 'cron'" class="dim small">{{ ct('readonly') }}</p>
    <template v-if="finished">
      <small :class="finished.code === 0 ? 'dim' : 'lv-warn'">{{
        finished.error || ct('exit', { code: finished.code })
      }}</small>
      <pre class="proc-diagnosis sched-output">{{ finished.out?.trim() || ct('no_output') }}</pre>
    </template>
    <LogViewer v-if="state.log" :view="state.log" />
  </div>
</template>

<script setup lang="ts">
// The process selected: its command, charts, details (folder, ports, service…), what to do with it, an
// explanation, and its logs.
import { computed } from 'vue'
import { t } from '../../i18n'
import type { ObservedProcess } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import { uptimeText } from '../dashboard/health'
import { sizeOf } from '../explorer/file-format'
import { LogViewer } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { openServerTerminal } from '../terminal/server-terminals'
import { diagnosis } from './process-list'
import ProcessChart from './ProcessChart.vue'
import {
  alertText,
  closeProcess,
  openProcessFolder,
  processesOf,
  setListSettings,
  showProcessLogs,
  signalProcess,
} from './processes-state'

const props = defineProps<{ session: ServerSession; process: ObservedProcess }>()

const state = processesOf(props.session)
const p = (key: string): string => t('proc.' + key)
// the history is not reactive: a new snapshot is what brings new samples
const history = computed(() => {
  if (!state.snapshot || !state.selected) return []
  return state.history.get(state.selected) ?? []
})
const rows = computed(() => {
  const details = state.details
  if (!details) return []
  const { process } = props
  return [
    ['PID / PPID', `${process.pid} / ${process.ppid}`],
    [p('user'), process.user],
    [p('folder'), details.cwd || p('restricted')],
    [p('service'), process.service || '—'],
    [p('container'), process.container || '—'],
    [p('ports'), details.ports || p('restricted')],
    [p('restartCount'), details.restarts || '—'],
  ]
})
const explanation = computed(() =>
  diagnosis(props.process, state.details, {
    t,
    size: sizeOf,
    age: seconds => uptimeText(seconds, t),
    alert: alertText,
  }),
)
const protectedProcess = computed(() => state.signaling || props.process.pid <= 1)
</script>

<template>
  <div class="proc-detail">
    <div class="proc-detail-head">
      <b>{{ process.name }} · PID {{ process.pid }}</b>
      <button class="ib" :title="t('panel.close')" @click="closeProcess(session)"><AppIcon name="x" /></button>
    </div>
    <pre class="proc-command">{{ state.details?.command || process.command }}</pre>
    <div class="proc-charts">
      <ProcessChart :history="history" metric="cpu" :title="p('cpu')" />
      <ProcessChart :history="history" metric="rss" :title="p('memory')" />
    </div>
    <small class="dim">{{ p('history') }}</small>
    <p v-if="state.detailError" class="err">{{ state.detailError }}</p>
    <p v-else-if="!state.details" class="dim">{{ t('dash.checking') }}</p>
    <div v-else class="kvtable">
      <div v-for="[key, value] in rows" :key="key" class="kvrow">
        <span class="k">{{ key }}</span><span class="v">{{ value }}</span>
      </div>
    </div>
    <div class="chips">
      <button class="chip" @click="setListSettings(session, { explain: !state.explain })">{{ p('understand') }}</button>
      <button class="chip" @click="openProcessFolder(session, process)">{{ p('folder') }}</button>
      <button class="chip" @click="showProcessLogs(session, process)">{{ p('logs') }}</button>
      <button class="chip" @click="openServerTerminal(session)">{{ p('ssh') }}</button>
      <button class="chip danger" :disabled="protectedProcess" @click="signalProcess(session, process, 'TERM')">
        {{ p('term') }}
      </button>
      <button class="chip danger" :disabled="protectedProcess" @click="signalProcess(session, process, 'KILL')">
        {{ p('kill') }}
      </button>
    </div>
    <pre v-if="state.explain" class="proc-diagnosis">{{ explanation }}</pre>
    <LogViewer v-if="state.log" :view="state.log" />
  </div>
</template>

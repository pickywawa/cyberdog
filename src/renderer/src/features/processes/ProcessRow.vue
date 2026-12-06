<script setup lang="ts">
// A process of the list: name, pid, user, state, alerts, CPU and memory; a click selects it, the context menu
// offers its details, copies, folder, logs, terminal and signals.
import { computed } from 'vue'
import { t } from '../../i18n'
import * as processTools from '@shared/processes/processes'
import type { ObservedProcess } from '@shared/processes/processes'
import AppIcon from '../../ui/AppIcon.vue'
import { openMenu } from '../../ui/menu/menu'
import { copyText } from '../explorer/file-operations'
import { sizeOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { openServerTerminal } from '../terminal/server-terminals'
import { percentText } from './process-list'
import {
  alertText,
  openProcessFolder,
  processesOf,
  selectProcess,
  showProcessLogs,
  signalProcess,
} from './processes-state'

const props = defineProps<{ session: ServerSession; process: ObservedProcess }>()

const state = processesOf(props.session)
const selected = computed(() => state.selected === processTools.identity(props.process))

function menu(event: MouseEvent): void {
  const { session, process } = props
  const p = (key: string) => t('proc.' + key)
  openMenu(event.clientX, event.clientY, [
    { label: p('details'), icon: 'info', run: () => void selectProcess(session, process) },
    { label: p('copyPid'), icon: 'copy', run: () => copyText(String(process.pid)) },
    { label: p('copyCommand'), icon: 'copy', run: () => copyText(process.command) },
    { label: p('folder'), icon: 'folder', run: () => void openProcessFolder(session, process) },
    { label: p('logs'), icon: 'scroll', run: () => void showProcessLogs(session, process) },
    { label: p('ports'), icon: 'globe', run: () => void selectProcess(session, process) },
    { label: p('ssh'), icon: 'terminal', run: () => openServerTerminal(session) },
    '-',
    { label: p('term'), icon: 'stop', danger: true, run: () => void signalProcess(session, process, 'TERM') },
    { label: p('kill'), icon: 'trash', danger: true, run: () => void signalProcess(session, process, 'KILL') },
  ])
}
</script>

<template>
  <div class="proc-row" :class="{ selected }" @contextmenu.prevent="menu">
    <button class="proc-main" :title="process.command" @click="selectProcess(session, process)">
      <b>{{ process.name }}</b>
      <small class="dim">PID {{ process.pid }} · {{ process.user }} · {{ process.state }}</small>
      <small v-for="(alert, index) in process.alerts" :key="index" class="lv-warn">{{ alertText(alert) }}</small>
    </button>
    <span class="proc-metrics">{{ percentText(process.cpu) }}<br />{{ sizeOf(process.rss) }}</span>
    <button
      class="ib danger"
      :title="t('proc.term')"
      :disabled="state.signaling || process.pid <= 1"
      @click="signalProcess(session, process, 'TERM')"
    >
      <AppIcon name="stop" />
    </button>
  </div>
</template>

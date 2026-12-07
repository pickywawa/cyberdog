<script setup lang="ts">
// The health panel: online or not, the alerts, the figures of the last check and the history of the checks.
// It checks every 10 seconds while its tab is the one shown.
import { computed, watch } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import { alertsOf, checkHealth, dashboardOf, type HealthCheck } from './dashboard-state'
import { msText } from './health'
import HealthMetrics from './HealthMetrics.vue'
import PackageCard from './PackageCard.vue'
import { checkPackages } from './packages-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = dashboardOf(props.session)
usePoll(
  () => props.active,
  10000,
  () => checkHealth(props.session),
)

// the updates: once when the panel is shown (dnf may take a while), not with every health check
watch(
  () => props.active,
  active => active && void checkPackages(props.session),
  { immediate: true },
)

const STATUS_LEVEL = { online: 'ok', offline: 'crit', checking: 'idle' } as const
const STATUS_TEXT = { online: 'dash.online', offline: 'dash.offline', checking: 'dash.checking' } as const

const machine = computed(() => {
  const data = state.data
  if (!data?.hostname) return `${props.session.server.user}@${props.session.server.host}`
  return [data.hostname, data.os || data.kernel].filter(Boolean).join(' · ')
})
const alerts = computed(() => alertsOf(props.session))
const time = (ts: number): string => new Date(ts).toLocaleTimeString(language())
const highest = computed(() => Math.max(50, ...state.history.map(check => check.ms ?? 0)))

const barStyle = (check: HealthCheck) => ({
  height: (check.ok ? Math.max(4, Math.round(((check.ms ?? 0) / highest.value) * 34)) : 34) + 'px',
})
const barTitle = (check: HealthCheck): string =>
  `${time(check.ts)} · ${check.ok ? msText(check.ms) : t('dash.offline')}`
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="checkHealth(session)"><AppIcon name="refresh" /></button>
    </template>
    <div class="dash-view">
      <div class="d-card d-status">
        <span class="dot" :class="'lv-' + STATUS_LEVEL[state.status]"></span>
        <div class="d-main">
          <b>{{ t(STATUS_TEXT[state.status]) }}</b>
          <small>{{ machine }}</small>
        </div>
        <small v-if="state.last" class="dim">{{ t('dash.last_check', { time: time(state.last) }) }}</small>
      </div>
      <div class="d-card">
        <h4>{{ t('dash.alerts') }}</h4>
        <div v-for="(alert, index) in alerts" :key="index" class="alert" :class="'lv-' + alert.level">
          <span><AppIcon name="alert" /></span><span>{{ alert.text }}</span>
        </div>
        <div v-if="!alerts.length" class="ok-line">{{ t('dash.no_alerts') }}</div>
      </div>
      <HealthMetrics v-if="state.data" :health="state.data" />
      <PackageCard :session="session" />
      <div class="d-card">
        <h4>{{ t('dash.history') }}</h4>
        <div class="hist">
          <span
            v-for="check in state.history"
            :key="check.ts"
            class="hb"
            :class="'lv-' + (check.ok ? 'ok' : 'crit')"
            :style="barStyle(check)"
            :title="barTitle(check)"
          ></span>
        </div>
      </div>
    </div>
  </PanelLayout>
</template>

<script setup lang="ts">
// The services panel: search, filter by state (with counts), and per unit its logs, start, stop or restart.
import type { ServiceUnit } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { openUnitLogs } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import {
  loadServices,
  runServiceAction,
  SERVICE_FILTERS,
  servicesOf,
  setServiceFilter,
  shownServices,
  type ServiceFilter,
} from './services-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = servicesOf(props.session)
usePoll(
  () => props.active,
  10000,
  () => loadServices(props.session),
)

const FILTERS = Object.keys(SERVICE_FILTERS) as ServiceFilter[]
const items = computed(() => shownServices(state))
const chipLabel = (filter: ServiceFilter): string =>
  `${t('svc.' + filter)} ${state.loaded ? state.list.filter(SERVICE_FILTERS[filter]).length : ''}`.trim()

function dotLevel(unit: ServiceUnit): string {
  if (unit.active === 'active') return 'ok'
  return unit.active === 'failed' ? 'crit' : 'idle'
}

const onQuery = (event: Event): void =>
  setServiceFilter(props.session, { query: (event.target as HTMLInputElement).value })
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="loadServices(session)"><AppIcon name="refresh" /></button>
    </template>
    <div class="svc-tools">
      <input class="s-filter" spellcheck="false" :value="state.query" :placeholder="t('svc.search')" @input="onQuery" />
      <div class="chips">
        <button
          v-for="filter in FILTERS"
          :key="filter"
          class="chip"
          :class="{ on: state.filter === filter }"
          @click="setServiceFilter(session, { filter })"
        >
          {{ chipLabel(filter) }}
        </button>
      </div>
    </div>
    <div class="svc-list">
      <div v-if="state.error" class="msg small err">{{ state.error }}</div>
      <div v-else-if="!state.loaded" class="msg small">{{ t('dash.checking') }}</div>
      <div v-else-if="!items.length" class="msg small">{{ t('svc.none') }}</div>
      <div v-for="unit in state.error ? [] : items" :key="unit.unit" class="svc">
        <span class="dot" :class="'lv-' + dotLevel(unit)" :title="`${unit.active} / ${unit.sub}`"></span>
        <div class="svc-main">
          <b>{{ unit.unit.replace(/\.service$/, '') }}</b>
          <small class="dim">{{ unit.desc }}</small>
        </div>
        <span class="svc-btns">
          <button class="ib" :title="t('svc.logs')" @click="openUnitLogs(session, unit.unit)">
            <AppIcon name="scroll" />
          </button>
          <template v-if="unit.active === 'active'">
            <button
              class="ib"
              :title="t('svc.restart')"
              :disabled="state.busy.has(unit.unit)"
              @click="runServiceAction(session, unit.unit, 'restart')"
            >
              <AppIcon name="refresh" />
            </button>
            <button
              class="ib"
              :title="t('svc.stop')"
              :disabled="state.busy.has(unit.unit)"
              @click="runServiceAction(session, unit.unit, 'stop')"
            >
              <AppIcon name="stop" />
            </button>
          </template>
          <template v-else>
            <button
              class="ib"
              :title="t('svc.start')"
              :disabled="state.busy.has(unit.unit)"
              @click="runServiceAction(session, unit.unit, 'start')"
            >
              <AppIcon name="play" />
            </button>
            <button
              v-if="unit.active === 'failed'"
              class="ib"
              :title="t('svc.restart')"
              :disabled="state.busy.has(unit.unit)"
              @click="runServiceAction(session, unit.unit, 'restart')"
            >
              <AppIcon name="refresh" />
            </button>
          </template>
        </span>
      </div>
    </div>
  </PanelLayout>
</template>

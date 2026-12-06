<script setup lang="ts">
// The sessions of the instance (refreshed while shown): who, on which database, what it runs and for how long;
// cancel a query or end a session. For Redis, the clients.
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { endSession } from './db-actions'
import { cellOf, durationText, isActiveSession, sessionLevel } from './db-format'
import type { InstanceState } from './db-store'
import SlotState from './SlotState.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const clients = computed(() =>
  (props.state.activity.value?.clients ?? []).map(client => ({
    ...client,
    working: !!client.cmd && !/^(client|ping|null)/.test(client.cmd),
    detail: [
      `db${client.db}`,
      client.cmd || '—',
      t('db.age', { time: durationText(Number(client.age) || 0, t) }),
      t('db.idle', { time: durationText(Number(client.idle) || 0, t) }),
    ].join(' · '),
  })),
)

const sessions = computed(() => {
  const table = props.state.activity.value?.results?.[0]
  const { engine } = props.instance
  return (table?.rows ?? []).map(row => {
    const cell = (column: string) => cellOf(table ?? {}, row, column) ?? ''
    const state = cell('state')
    const seconds = Number(cell('seconds')) || 0
    const facts = [`#${cell('pid')}`, cell('client'), state, seconds ? durationText(seconds, t) : '']
    return {
      pid: cell('pid'),
      state,
      who: `${cell('user') || '—'}${cell('database') ? ' @ ' + cell('database') : ''}`,
      detail: [...facts, cell('application'), cell('waiting')].filter(Boolean).join(' · '),
      query: cell('query'),
      active: isActiveSession(engine, state),
      level: sessionLevel(engine, state, seconds),
    }
  })
})
</script>

<template>
  <SlotState :loaded="state.activity">
    <template v-if="instance.engine === 'redis'">
      <small class="dim">{{ t('db.n_clients', { n: clients.length }) }}</small>
      <div class="svc-list">
        <div v-for="client in clients" :key="client.id" class="dk">
          <span class="dot" :class="client.working ? 'lv-ok' : 'lv-idle'"></span>
          <div class="svc-main">
            <b>{{ client.addr }}{{ client.name ? ' · ' + client.name : '' }}</b>
            <small class="dim">{{ client.detail }}</small>
          </div>
          <span class="svc-btns">
            <button class="ib" :title="t('db.kill')" @click="endSession(session, client.id, true, client.addr)">
              <AppIcon name="x" />
            </button>
          </span>
        </div>
      </div>
    </template>
    <template v-else>
      <small class="dim">{{ t('db.n_sessions', { n: sessions.length }) }}</small>
      <div class="svc-list">
        <div v-for="item in sessions" :key="item.pid" class="dk db-session">
          <span class="dot" :class="'lv-' + item.level" :title="item.state"></span>
          <div class="svc-main">
            <b>{{ item.who }}</b>
            <small class="dim">{{ item.detail }}</small>
            <code v-if="item.query && item.active" class="db-query" :title="item.query">{{ item.query }}</code>
          </div>
          <span class="svc-btns">
            <button
              v-if="item.active"
              class="ib"
              :title="t('db.cancel')"
              @click="endSession(session, item.pid, false, '#' + item.pid)"
            >
              <AppIcon name="stop" />
            </button>
            <button class="ib" :title="t('db.kill')" @click="endSession(session, item.pid, true, '#' + item.pid)">
              <AppIcon name="x" />
            </button>
          </span>
        </div>
        <div v-if="!sessions.length" class="msg small">{{ t('db.no_sessions') }}</div>
      </div>
      <small class="dim">{{ t('db.auto_refresh') }}</small>
    </template>
  </SlotState>
</template>

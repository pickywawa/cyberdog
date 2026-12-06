<script setup lang="ts">
// The users of the instance and their flags; one of them: its rights (PostgreSQL: on the databases and on the
// tables of the database browsed, MySQL: its GRANT lines). For Redis, the ACL rules.
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { openUser } from './db-actions'
import { cellOf, checkMarks } from './db-format'
import type { InstanceState } from './db-store'
import DbGrid from './DbGrid.vue'
import SlotState from './SlotState.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const PG_FLAGS = ['login', 'superuser', 'createdb', 'createrole', 'replication']

const aclUsers = computed(() =>
  (props.state.users.value?.users ?? []).map(line => {
    const [, name = '', ...rules] = String(line).split(' ')
    return { name, on: rules.includes('on'), rules: rules.join(' ') }
  }),
)

function pgDetail(cell: (column: string) => string): string {
  return [
    cell('member_of') ? t('db.member_of', { names: cell('member_of') }) : '',
    cell('connlimit') && cell('connlimit') !== '-1' ? t('db.connlimit', { n: cell('connlimit') }) : '',
    cell('valid_until') ? t('db.valid_until', { date: cell('valid_until') }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

const users = computed(() => {
  const table = props.state.users.value?.results?.[0]
  const postgres = props.instance.engine === 'postgres'
  return (table?.rows ?? []).map(row => {
    const cell = (column: string) => cellOf(table ?? {}, row, column) ?? ''
    const chips = postgres
      ? PG_FLAGS.filter(flag => cell(flag) === 't').map(flag => t('db.flag.' + flag))
      : [cell('plugin'), cell('no_password') === 'yes' ? t('db.flag.no_password') : ''].filter(Boolean)
    const host = cell('host') || null
    return { name: cell('name'), host, super: cell('superuser') === 't', chips, detail: postgres ? pgDetail(cell) : '' }
  })
})

const user = computed(() => props.state.user)
const grants = computed(() => user.value?.data?.results ?? [])
const grantsDb = computed(() => props.state.data.db || props.state.sql.db || 'postgres')
</script>

<template>
  <template v-if="user">
    <div class="db-crumbs">
      <button class="linkish" @click="openUser(session, null)">{{ t('db.view.users') }}</button>
      <span class="dim">›</span>
      <b>{{ user.name + (user.host ? '@' + user.host : '') }}</b>
    </div>
    <div v-if="user.error" class="msg small err db-err">{{ user.error }}</div>
    <div v-else-if="!user.data" class="msg small">{{ t('dash.checking') }}</div>
    <template v-else-if="instance.engine === 'mysql'">
      <pre v-for="(row, index) in grants[0]?.rows ?? []" :key="index" class="kube-text db-grant">{{ row[0] }}</pre>
    </template>
    <template v-else>
      <h4 class="db-h">{{ t('db.grants_db') }}</h4>
      <DbGrid v-if="grants[0]" :columns="grants[0].columns ?? []" :rows="checkMarks(grants[0].rows)" />
      <h4 class="db-h">{{ t('db.grants_tables', { db: grantsDb }) }}</h4>
      <DbGrid v-if="grants[1]?.rows.length" :columns="grants[1].columns ?? []" :rows="grants[1].rows" />
      <div v-else class="msg small">{{ t('db.no_grants') }}</div>
    </template>
  </template>
  <SlotState v-else :loaded="state.users">
    <template v-if="instance.engine === 'redis'">
      <p class="security-note dim">{{ t('db.acl_note') }}</p>
      <div class="svc-list">
        <div v-for="acl in aclUsers" :key="acl.name" class="dk">
          <span class="dot" :class="acl.on ? 'lv-ok' : 'lv-idle'"></span>
          <div class="svc-main">
            <b>{{ acl.name }}</b>
            <code class="db-query">{{ acl.rules }}</code>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="svc-list">
      <div
        v-for="item in users"
        :key="item.name + '@' + item.host"
        class="dk click"
        @click="openUser(session, item.name, item.host)"
      >
        <span class="dk-ic"><AppIcon :name="item.super ? 'shield' : 'user'" /></span>
        <div class="svc-main">
          <b>{{ item.name + (item.host ? '@' + item.host : '') }}</b>
          <small v-if="item.detail" class="dim">{{ item.detail }}</small>
          <span class="dk-res">
            <span
              v-for="chip in item.chips"
              :key="chip"
              class="mchip"
              :class="/super|root/.test(chip) ? 'lv-warn' : 'lv-idle'"
            >
              {{ chip }}
            </span>
          </span>
        </div>
        <span class="dim"><AppIcon name="chevron-right" /></span>
      </div>
    </div>
  </SlotState>
</template>

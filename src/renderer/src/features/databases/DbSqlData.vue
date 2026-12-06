<script setup lang="ts">
// The read-only browser of PostgreSQL and MySQL: the databases (system ones last), the tables of one (searchable),
// then a table: its rows a page at a time, or its structure.
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import { databaseTools } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import { sizeOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { openEditorOn } from './db-actions'
import { browseTo } from './db-browse'
import { cellOf, numberText, tableLabel } from './db-format'
import { backupDatabase, setTableQuery, type InstanceState } from './db-store'
import DbBackupLine from './DbBackupLine.vue'
import DbTableView from './DbTableView.vue'
import SlotState from './SlotState.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const data = computed(() => props.state.data)
const system = computed(
  () => new Set(props.instance.engine === 'redis' ? [] : databaseTools.SYSTEM_DBS[props.instance.engine]),
)
const lang = language()

const databases = computed(() => {
  const table = props.state.databases.value?.results[0]
  if (!table) return []
  const isSystem = (name: string) => (system.value.has(name) ? 1 : 0)
  return [...table.rows]
    .sort((a, b) => isSystem(a[0] ?? '') - isSystem(b[0] ?? '') || (a[0] ?? '').localeCompare(b[0] ?? ''))
    .map(row => {
      const meta = (column: string) => cellOf(table, row, column)
      const size = meta('size')
      const connections = meta('connections')
      const details = [
        size ? sizeOf(+size) : null,
        meta('tables') != null ? t('db.n_tables', { n: numberText(meta('tables'), lang) }) : null,
        meta('owner') != null ? t('db.owner', { name: meta('owner') }) : null,
        connections && +connections ? t('db.n_conn', { n: connections }) : null,
        meta('encoding'),
      ]
      const name = row[0] ?? ''
      return { name, system: system.value.has(name), details: details.filter(Boolean).join(' · ') }
    })
})

const tables = computed(() => {
  const table = props.state.tables.value?.results[0]
  if (!table) return []
  const query = data.value.query.toLowerCase()
  return table.rows
    .map(row => {
      const meta = (column: string) => cellOf(table, row, column)
      const schema = meta('schema') ?? ''
      const name = meta('name') ?? ''
      const kind = meta('kind') ?? 'table'
      const details = [
        kind !== 'table' ? t('db.kind.' + kind) : null,
        meta('rows') != null ? t('db.n_rows', { n: Number(meta('rows')) }) : null,
        meta('size') ? sizeOf(Number(meta('size'))) : null,
        meta('engine'),
      ]
      return { schema, name, kind, details: details.filter(Boolean).join(' · ') }
    })
    .filter(table => !query || `${table.schema}.${table.name}`.toLowerCase().includes(query))
})
const anyTable = computed(() => !!props.state.tables.value?.results[0]?.rows.length)
const setQuery = (event: Event) => setTableQuery(props.state, (event.target as HTMLInputElement).value)
</script>

<template>
  <SlotState :loaded="state.databases">
    <div class="db-crumbs">
      <button class="linkish" :class="{ on: !data.db }" @click="browseTo(session, null)">
        {{ t('db.databases') }}
      </button>
      <template v-if="data.db">
        <span class="dim">›</span>
        <button class="linkish" :class="{ on: !data.table }" @click="browseTo(session, data.db)">{{ data.db }}</button>
      </template>
      <template v-if="data.db && data.table">
        <span class="dim">›</span>
        <b>{{ tableLabel(data.table, data.db) }}</b>
      </template>
    </div>
    <template v-if="!data.db">
      <div class="svc-list">
        <div
          v-for="db in databases"
          :key="db.name"
          class="dk click"
          :class="{ 'db-sys': db.system }"
          data-testid="db-database"
          @click="browseTo(session, db.name)"
        >
          <span class="dk-ic"><AppIcon name="database" /></span>
          <div class="svc-main">
            <b>{{ db.name + (db.system ? ' · ' + t('db.system') : '') }}</b>
            <small class="dim">{{ db.details }}</small>
          </div>
          <span class="svc-btns">
            <button
              class="ib"
              :title="t('db.backup.db', { name: db.name })"
              :disabled="!!state.backingUp"
              @click.stop="backupDatabase(session, instance, db.name)"
            >
              <AppIcon name="archive" />
            </button>
          </span>
        </div>
      </div>
      <DbBackupLine :session="session" :backup="state.backup" />
    </template>
    <template v-else-if="!data.table">
      <div class="chips">
        <button class="chip" :disabled="!!state.backingUp" @click="backupDatabase(session, instance, data.db)">
          <AppIcon name="archive" />
          <span>{{ state.backingUp === data.db ? t('db.backup.busy') : t('db.backup.db', { name: data.db }) }}</span>
        </button>
        <button class="chip" @click="openEditorOn(session, data.db)">
          <AppIcon name="file-code" /><span>{{ t('db.open_sql') }}</span>
        </button>
      </div>
      <DbBackupLine :session="session" :backup="state.backup" />
      <SlotState :loaded="state.tables">
        <input
          class="s-filter"
          spellcheck="false"
          :placeholder="t('db.search_tables')"
          :value="data.query"
          @input="setQuery"
        />
        <div class="svc-list">
          <div
            v-for="table in tables"
            :key="table.schema + '.' + table.name"
            class="dk click"
            data-testid="db-table"
            @click="browseTo(session, data.db, { schema: table.schema, name: table.name })"
          >
            <span class="dk-ic"><AppIcon :name="table.kind === 'table' ? 'grid' : 'eye'" /></span>
            <div class="svc-main">
              <b>{{ tableLabel(table, data.db) }}</b>
              <small class="dim">{{ table.details }}</small>
            </div>
          </div>
          <div v-if="!tables.length" class="msg small">{{ t(anyTable ? 'db.no_match' : 'db.no_tables') }}</div>
        </div>
      </SlotState>
    </template>
    <DbTableView v-else :session="session" :instance="instance" :state="state" />
  </SlotState>
</template>

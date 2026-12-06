<script setup lang="ts">
// A table: its rows (100 a page, read only, copied as CSV) or its structure (columns and indexes).
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { toast } from '../../ui/toast'
import type { ServerSession } from '../server-tab/server-session'
import { openEditorOn } from './db-actions'
import { showTablePart, turnPage } from './db-browse'
import { checkMarks, csvOf, numberText, tableIdent } from './db-format'
import type { InstanceState } from './db-store'
import DbGrid from './DbGrid.vue'
import SlotState from './SlotState.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const PARTS = [
  ['data', 'grid'],
  ['structure', 'info'],
] as const

const data = computed(() => props.state.data)
const page = computed(() => props.state.preview.value?.results[0])
const structure = computed(() => props.state.columns.value?.results ?? [])
const from = computed(() => data.value.page * 100)
const lang = language()

function query(): void {
  const { db, table } = data.value
  if (db && table)
    openEditorOn(props.session, db, `SELECT * FROM ${tableIdent(props.instance.engine, table)}\nLIMIT 100;`)
}

function copyCsv(): void {
  if (!page.value) return
  void navigator.clipboard.writeText(csvOf(page.value.columns ?? [], page.value.rows))
  toast(t('db.copied'))
}
</script>

<template>
  <div class="db-row">
    <div class="seg">
      <button
        v-for="[part, icon] in PARTS"
        :key="part"
        :class="{ on: data.tableTab === part }"
        @click="showTablePart(session, part)"
      >
        <AppIcon :name="icon" /><span>{{ t('db.table.' + part) }}</span>
      </button>
    </div>
    <button class="chip" @click="query">
      <AppIcon name="file-code" /><span>{{ t('db.open_sql') }}</span>
    </button>
  </div>
  <SlotState v-if="data.tableTab === 'structure'" :loaded="state.columns">
    <h4 class="db-h">{{ t('db.columns') }}</h4>
    <DbGrid
      v-if="structure[0]"
      :columns="structure[0].columns ?? []"
      :rows="checkMarks(structure[0].rows, ['f', '0'])"
    />
    <template v-if="structure[1]?.rows.length">
      <h4 class="db-h">{{ t('db.indexes') }}</h4>
      <DbGrid :columns="structure[1].columns ?? []" :rows="structure[1].rows" />
    </template>
  </SlotState>
  <SlotState v-else :loaded="state.preview">
    <div v-if="page" class="db-row">
      <span class="dim">
        {{
          page.rows.length
            ? t('db.range', { from: numberText(from + 1, lang), to: numberText(from + page.rows.length, lang) })
            : t('db.no_rows')
        }}
      </span>
      <span class="mchip lv-idle">{{ t('db.read_only') }}</span>
      <span class="dk-acts">
        <button class="ib" :title="t('db.prev')" :disabled="!data.page" @click="turnPage(session, -1)">
          <AppIcon name="chevron-up" />
        </button>
        <button class="ib" :title="t('db.next')" :disabled="page.rows.length < 100" @click="turnPage(session, 1)">
          <AppIcon name="chevron-down" />
        </button>
        <button class="ib" :title="t('db.copy_csv')" @click="copyCsv"><AppIcon name="copy" /></button>
      </span>
    </div>
    <DbGrid v-if="page?.columns" :columns="page.columns" :rows="page.rows" />
  </SlotState>
</template>

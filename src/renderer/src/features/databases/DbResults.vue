<script setup lang="ts">
// What a script returned: each statement with its rows (copied as CSV) or the rows changed, a Redis reply as text,
// the error that stopped it.
import type { DbResult, DbTable } from '@shared/ops/types'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { toast } from '../../ui/toast'
import { csvOf, numberText } from './db-format'
import DbGrid from './DbGrid.vue'

defineProps<{ result: DbResult; redis: boolean }>()

const lang = language()
const firstLine = (statement: string): string => statement.split('\n')[0]?.slice(0, 120) ?? ''

function info(table: DbTable): string {
  if (!table.columns) return t('db.affected', { n: Number(table.affected ?? 0) })
  const key = table.truncated ? 'db.rows_cut' : 'db.rows'
  return t(key, { n: Number(table.total ?? table.rows.length), shown: numberText(table.rows.length, lang) })
}

function copyCsv(table: DbTable): void {
  void navigator.clipboard.writeText(csvOf(table.columns ?? [], table.rows))
  toast(t('db.copied'))
}
</script>

<template>
  <small v-if="result.ms != null" class="dim">
    {{ t('db.took', { ms: numberText(result.ms, lang), n: result.results.length }) }}
  </small>
  <div v-for="(table, index) in result.results" :key="index" class="db-res">
    <template v-if="redis">
      <code class="db-stmt" :title="table.statement">{{ firstLine(table.statement) }}</code>
      <pre class="kube-text">{{ table.text || '(empty)' }}</pre>
    </template>
    <template v-else>
      <div class="db-row">
        <code class="db-stmt" :title="table.statement">{{ firstLine(table.statement) }}</code>
        <small class="dim">{{ info(table) }}</small>
        <button v-if="table.columns" class="ib" :title="t('db.copy_csv')" @click="copyCsv(table)">
          <AppIcon name="copy" />
        </button>
      </div>
      <DbGrid v-if="table.columns" :columns="table.columns" :rows="table.rows" />
    </template>
  </div>
  <div v-if="result.error" class="db-res">
    <code v-if="result.error.statement" class="db-stmt" :title="result.error.statement">
      {{ firstLine(result.error.statement) }}
    </code>
    <div class="msg small err db-err">{{ result.error.message }}</div>
  </div>
  <small v-if="result.cut" class="dim">{{ t('db.cut') }}</small>
</template>

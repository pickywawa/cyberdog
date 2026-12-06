<script setup lang="ts">
// Rows in a table (NULL shown as such, long values cut); a double-click copies the cell.
import type { DbCell } from '@shared/ops/types'
import { t } from '../../i18n'
import { toast } from '../../ui/toast'

defineProps<{ columns: readonly string[]; rows: ReadonlyArray<readonly DbCell[]> }>()

const shown = (value: string): string => (value.length > 300 ? value.slice(0, 300) + '…' : value)

function copy(value: DbCell): void {
  void navigator.clipboard.writeText(value ?? '')
  toast(t('db.copied'))
}
</script>

<template>
  <div class="db-grid-wrap">
    <table class="db-grid">
      <thead>
        <tr>
          <th v-for="(column, index) in columns" :key="index" :title="column">{{ column }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="index">
          <template v-for="(value, column) in row" :key="column">
            <td v-if="value == null" class="null" @dblclick="copy(value)">NULL</td>
            <td v-else :title="value.slice(0, 4000)" @dblclick="copy(value)">{{ shown(value) }}</td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
// The results of the actions run from the tab, the last one first: its exit code, its output, the files downloaded.
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { revealFile, revealLabel } from '../explorer/file-operations'
import { clearResults, type ActionResult, type ActionsView } from './action-run'

defineProps<{ view: ActionsView }>()

function level(result: ActionResult): string {
  if (result.status === 'running') return 'idle'
  return result.code === 0 ? 'ok' : 'crit'
}

const statusText = (result: ActionResult): string =>
  result.status === 'running' ? t('qa.running') : `${t('qa.exit', { code: result.code })} · ${result.ms ?? 0} ms`

const output = (result: ActionResult): string =>
  result.status === 'running' ? '' : result.out?.trim() || t('qa.no_output')

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

function toggled(result: ActionResult, event: Event): void {
  result.open = (event.target as HTMLDetailsElement).open
}
</script>

<template>
  <template v-if="view.results.length">
    <div class="qa-results-head">
      <h4>{{ t('qa.results') }}</h4>
      <button class="chip" @click="clearResults(view)">{{ t('qa.clear') }}</button>
    </div>
    <details
      v-for="(result, index) in view.results"
      :key="view.results.length - index"
      class="res"
      :open="result.open"
      data-testid="action-result"
      @toggle="toggled(result, $event)"
    >
      <summary>
        <span class="res-title">{{ result.server }} · {{ result.name }}</span>
        <span class="mchip" :class="'lv-' + level(result)">{{ statusText(result) }}</span>
      </summary>
      <pre>{{ output(result) }}</pre>
      <div v-if="result.files?.length" class="qa-files">
        <button
          v-for="file in result.files"
          :key="file"
          type="button"
          class="chip"
          :title="file"
          @click="revealFile(file)"
        >
          <AppIcon name="download" /><span>{{ fileName(file) }} · {{ revealLabel() }}</span>
        </button>
      </div>
    </details>
  </template>
</template>

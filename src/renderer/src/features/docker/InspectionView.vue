<script setup lang="ts">
// The summary of an inspection (key, value), with the raw JSON folded below.
import type { DockerInspection } from '@shared/ops/types'
import { t } from '../../i18n'

defineProps<{ data: DockerInspection | null; error: string | null }>()
</script>

<template>
  <div v-if="error" class="msg small err">{{ error }}</div>
  <div v-else-if="!data" class="msg small">{{ t('dash.checking') }}</div>
  <template v-else>
    <div class="kvtable">
      <div v-for="[key, value] in data.rows" :key="key" class="kvrow">
        <span class="k">{{ key }}</span>
        <span class="v">{{ Array.isArray(value) ? value.join('\n') : value }}</span>
      </div>
    </div>
    <details class="res">
      <summary>{{ t('docker.raw') }}</summary>
      <pre>{{ data.raw }}</pre>
    </details>
  </template>
</template>

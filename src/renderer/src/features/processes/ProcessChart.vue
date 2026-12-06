<script setup lang="ts">
// The CPU or memory of a process over the last 5 minutes.
import { computed } from 'vue'
import type { ProcessSample } from '../../services/shared-modules'
import { sizeOf } from '../explorer/file-format'
import { chartOf } from './process-list'

const props = defineProps<{ history: ProcessSample[]; metric: 'cpu' | 'rss'; title: string }>()

const chart = computed(() => chartOf(props.history, props.metric))
const range = computed(() => {
  const value = chart.value
  if (!value) return '—'
  if (props.metric === 'cpu') return `${value.min.toFixed(1)}–${value.max.toFixed(1)}%`
  return `${sizeOf(value.min)}–${sizeOf(value.max)}`
})
</script>

<template>
  <div class="proc-chart">
    <small class="dim">{{ title }}</small>
    <svg viewBox="0 0 240 48" role="img" :aria-label="metric === 'cpu' ? 'CPU' : 'RAM'">
      <polyline :points="chart?.points ?? ''" fill="none" stroke="currentColor" stroke-width="2" />
    </svg>
    <small class="dim">{{ range }}</small>
  </div>
</template>

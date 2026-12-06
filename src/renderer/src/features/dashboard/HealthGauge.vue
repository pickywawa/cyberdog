<script setup lang="ts">
// A ring gauge of the health panel (CPU, memory, load).
import { computed } from 'vue'
import type { Level } from './health'

const props = defineProps<{ pct: number; label: string; sub?: string; level: Level }>()

const RADIUS = 26
const CIRCLE = 2 * Math.PI * RADIUS
const dash = computed(() => `${(CIRCLE * Math.max(0, Math.min(100, props.pct))) / 100} ${CIRCLE}`)
</script>

<template>
  <div class="gauge">
    <div class="ring">
      <svg viewBox="0 0 64 64">
        <circle class="g-bg" cx="32" cy="32" :r="RADIUS" />
        <circle
          class="g-fg"
          :class="'lv-' + level"
          cx="32"
          cy="32"
          :r="RADIUS"
          :stroke-dasharray="dash"
          transform="rotate(-90 32 32)"
        />
      </svg>
      <span>{{ Math.round(pct) }}%</span>
    </div>
    <b>{{ label }}</b>
    <small>{{ sub ?? '' }}</small>
  </div>
</template>

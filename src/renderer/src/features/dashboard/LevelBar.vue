<script setup lang="ts">
// A thin bar filled to a percentage, colored by its level (disks, swap).
import type { Level } from './health'

defineProps<{ pct: number; level: Level }>()
</script>

<template>
  <div class="bar"><i :class="'lv-' + level" :style="{ width: Math.max(2, Math.min(100, pct)) + '%' }"></i></div>
</template>

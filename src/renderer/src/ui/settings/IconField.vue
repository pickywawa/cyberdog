<script setup lang="ts">
// An input or a select behind an icon cell, with an optional trailing button (server editor and settings).
import AppIcon from '../AppIcon.vue'

defineProps<{ icon: string; select?: boolean; narrow?: boolean }>()
</script>

<template>
  <span class="se-input" :class="{ 'is-select': select, 'se-input-narrow': narrow }">
    <span class="se-ic"><AppIcon :name="icon" /></span>
    <slot />
    <slot name="trailing" />
  </span>
</template>

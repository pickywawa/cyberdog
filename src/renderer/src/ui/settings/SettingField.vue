<script setup lang="ts">
// One setting: its title and control, then its explanation in smaller text (Settings, server's Other options).
// inline: a small control on the title's line.
defineProps<{ title: string; help?: string; inline?: boolean }>()
</script>

<template>
  <div class="setting">
    <label class="setting-label" :class="{ 'inline-setting': inline }">
      <span class="setting-title">{{ title }}</span>
      <slot />
    </label>
    <p v-if="help" class="setting-help">{{ help }}</p>
  </div>
</template>

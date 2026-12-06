<script setup lang="ts">
// A setting that is a checkbox, with its explanation.
defineProps<{ title: string; help?: string; disabled?: boolean }>()
const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <div class="setting">
    <label class="check setting-label">
      <input v-model="checked" type="checkbox" :disabled="disabled" />
      <span class="setting-title">{{ title }}</span>
    </label>
    <p v-if="help" class="setting-help in-check">{{ help }}</p>
  </div>
</template>

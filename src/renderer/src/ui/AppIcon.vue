<script setup lang="ts">
// An icon of the set (ui/icons.ts); the markup is the application's own, never text from elsewhere.
import { computed } from 'vue'
import { iconSvg } from './icons'

const props = defineProps<{ name: string; cls?: string }>()
const svg = computed(() => iconSvg(props.name, props.cls))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- the icon set's own SVG -->
  <span class="icon-wrap" v-html="svg"></span>
</template>

<style scoped>
.icon-wrap {
  display: contents;
}
</style>

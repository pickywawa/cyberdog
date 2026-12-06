<script setup lang="ts">
// A question with several answers; the first is the main one.
import { onMounted, ref } from 'vue'

defineProps<{ title: string; message: string; buttons: string[]; danger: number }>()
const emit = defineEmits<{ close: [index: number] }>()

const card = ref<HTMLElement>()
onMounted(() => card.value?.querySelector<HTMLButtonElement>('button.primary')?.focus())

function buttonClass(index: number, danger: number): string {
  if (index === 0) return 'primary'
  return index === danger ? 'danger-btn' : ''
}
</script>

<template>
  <div ref="card" class="card choice-card" role="alertdialog" aria-modal="true" :aria-label="title" tabindex="-1">
    <h3>{{ title }}</h3>
    <p class="choice-text">{{ message }}</p>
    <div class="btns">
      <button
        v-for="(label, index) in buttons"
        :key="index"
        type="button"
        :class="buttonClass(index, danger)"
        @click="emit('close', index)"
      >
        {{ label }}
      </button>
    </div>
  </div>
</template>

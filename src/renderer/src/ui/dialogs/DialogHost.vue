<script setup lang="ts">
// #modal: the dialogs of the stack. The last ordinary dialog is shown (the ones under it keep their state);
// an overlay dialog (a question) shows over everything in its own layer.
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { closeDialog, dialogStack, topDialog } from './dialogs'

const layered = computed(() => dialogStack.filter(dialog => !dialog.options.overlay))
const overlays = computed(() => dialogStack.filter(dialog => dialog.options.overlay))
const shownId = computed(() => layered.value.at(-1)?.id)

function dismissOnEscape(event: KeyboardEvent): void {
  const dialog = topDialog()
  if (event.key !== 'Escape' || !dialog) return
  event.preventDefault()
  event.stopPropagation()
  closeDialog(dialog)
}

onMounted(() => document.addEventListener('keydown', dismissOnEscape, true))
onBeforeUnmount(() => document.removeEventListener('keydown', dismissOnEscape, true))

function dismissShown(): void {
  const dialog = layered.value.at(-1)
  if (dialog) closeDialog(dialog)
}
</script>

<template>
  <div v-if="layered.length" id="modal" @mousedown.self="dismissShown">
    <component
      :is="dialog.component"
      v-for="dialog in layered"
      v-show="dialog.id === shownId"
      :key="dialog.id"
      v-bind="dialog.props"
      @close="(answer: unknown) => closeDialog(dialog, answer ?? null, true)"
    />
  </div>
  <div v-for="dialog in overlays" :key="dialog.id" class="conflict-overlay" @mousedown.self="closeDialog(dialog)">
    <component
      :is="dialog.component"
      v-bind="dialog.props"
      @close="(answer: unknown) => closeDialog(dialog, answer ?? null, true)"
    />
  </div>
</template>

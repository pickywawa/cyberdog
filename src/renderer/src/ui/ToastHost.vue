<script setup lang="ts">
import { hideToast, toastState } from './toast'

function runAction(): void {
  hideToast()
  toastState.action?.run()
}
</script>

<template>
  <div v-if="toastState.visible" id="toast" :class="{ err: toastState.error }" role="status">
    {{ toastState.message }}
    <button v-if="toastState.action" type="button" class="toast-btn" @click="runAction">
      {{ toastState.action.label }}
    </button>
  </div>
</template>

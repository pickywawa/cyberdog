<script setup lang="ts">
// The frame of the larger dialogs (server editor, account, teams, vaults, bastions): a title, a close button,
// the content; Tab stays inside the dialog.
import { nextTick, onMounted, ref, useId } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../AppIcon.vue'

defineProps<{ title: string; cls?: string }>()
const emit = defineEmits<{ close: [] }>()

const card = ref<HTMLElement>()
const titleId = useId()

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]'

function keepFocusInside(event: KeyboardEvent): void {
  const items = [...(card.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
    element => element.getClientRects().length,
  )
  const [first, last] = [items[0], items.at(-1)]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

onMounted(async () => {
  await nextTick()
  const target =
    card.value?.querySelector<HTMLElement>('.standalone-body input:not(:disabled)') ??
    card.value?.querySelector<HTMLElement>('button:not(:disabled)')
  target?.focus()
})
</script>

<template>
  <section
    ref="card"
    class="card standalone-dialog"
    :class="cls"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="titleId"
    @keydown.tab="keepFocusInside"
  >
    <div class="standalone-head">
      <slot name="head">
        <h3 :id="titleId">{{ title }}</h3>
      </slot>
      <button
        type="button"
        class="ib"
        :aria-label="t('dialog.close')"
        :title="t('dialog.close')"
        @click="emit('close')"
      >
        <AppIcon name="x" />
      </button>
    </div>
    <div class="standalone-body">
      <slot />
    </div>
    <slot name="foot" />
  </section>
</template>

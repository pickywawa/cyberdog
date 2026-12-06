<script setup lang="ts">
// The head (name, actions, close button) and the body of a panel; every panel is laid out with it.
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { usePanel } from './panel-context'

/** flush: a body without padding (lists, tables, the editor) */
defineProps<{ title?: string; flush?: boolean }>()

const panel = usePanel()
</script>

<template>
  <div class="rp-head">
    <span class="rp-title">{{ title ?? panel.title }}</span>
    <span class="rp-actions"><slot name="actions" /></span>
    <button class="ib" :title="t('panel.close')" data-testid="panel-close" @click="panel.close()">
      <AppIcon name="x" />
    </button>
  </div>
  <div class="rp-body" :class="{ flush }"><slot /></div>
</template>

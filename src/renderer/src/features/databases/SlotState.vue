<script setup lang="ts">
// Until a view has what it loaded: its error, or "checking…". The content shows once the value is there.
import { t } from '../../i18n'
import type { Slot } from './db-store'

defineProps<{ loaded: Slot<unknown> }>()
</script>

<template>
  <div v-if="loaded.error" class="msg small err db-err">{{ loaded.error }}</div>
  <div v-else-if="!loaded.value" class="msg small">{{ t('dash.checking') }}</div>
  <slot v-else />
</template>

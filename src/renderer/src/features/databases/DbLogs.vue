<script setup lang="ts">
// The log of the database server (its file, its unit in the journal or its container), live while shown.
import type { DbInstance } from '@shared/ops/types'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { connectionId } from '../explorer/connection'
import { createLogView, LogViewer, startLog, stopLog, type LogView } from '../logs'
import type { ServerSession } from '../server-tab/server-session'

const props = defineProps<{ session: ServerSession; instance: DbInstance }>()

const view = ref<LogView | null>(null)
const error = ref('')
let closed = false

onMounted(async () => {
  try {
    const spec = await api.invoke('db:log', await connectionId(props.session.connection), props.instance.id)
    if (closed) return
    view.value = createLogView(props.session.connection)
    void startLog(view.value, spec)
  } catch (failure) {
    error.value = errorText(failure)
  }
})
onBeforeUnmount(() => {
  closed = true
  if (view.value) stopLog(view.value)
})
</script>

<template>
  <LogViewer v-if="view" :view="view" />
  <div v-else-if="error" class="msg small err db-err">{{ error }}</div>
  <div v-else class="msg small">{{ t('dash.checking') }}</div>
</template>

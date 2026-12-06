<script setup lang="ts">
// The databases panel: PostgreSQL, MySQL / MariaDB and Redis found on the server (services, processes, Docker
// containers), or the one open. The sessions are refreshed while their view is shown.
import { computed, onMounted } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import { loadActivity } from './db-browse'
import { databasesOf, discover, refreshDatabases, selectedInstance } from './db-store'
import DbInstanceView from './DbInstanceView.vue'
import DbList from './DbList.vue'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = databasesOf(props.session)
const instance = computed(() => selectedInstance(state))

onMounted(() => !state.loaded && void discover(props.session))
usePoll(
  () => props.active && !!instance.value && state.view === 'activity',
  5000,
  () => loadActivity(props.session),
)
</script>

<template>
  <PanelLayout :flush="!!instance && state.view === 'logs'">
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="refreshDatabases(session)"><AppIcon name="refresh" /></button>
    </template>
    <div class="docker-view db-view">
      <DbInstanceView v-if="instance" :session="session" :instance="instance" />
      <DbList v-else :session="session" />
    </div>
  </PanelLayout>
</template>

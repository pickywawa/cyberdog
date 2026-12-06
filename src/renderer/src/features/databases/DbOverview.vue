<script setup lang="ts">
// The overview of an instance: its tiles, the way to its data and its editor, and the backup of a Redis instance.
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import DbBackupLine from './DbBackupLine.vue'
import { overviewTiles } from './db-overview'
import { backupDatabase, setView, type InstanceState } from './db-store'
import SlotState from './SlotState.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const tiles = computed(() =>
  props.state.overview.value ? overviewTiles(props.instance, props.state.overview.value, { t, lang: language() }) : [],
)
const redis = computed(() => props.instance.engine === 'redis')
</script>

<template>
  <SlotState :loaded="state.overview">
    <div class="db-tiles">
      <div v-for="tile in tiles" :key="tile.label" class="db-tile">
        <small class="dim">{{ tile.label }}</small>
        <b :title="tile.value ?? ''">{{ tile.value ?? '—' }}</b>
        <small v-if="tile.sub" class="dim">{{ tile.sub }}</small>
      </div>
    </div>
    <div v-if="state.overview.value?.error" class="msg small err db-err">{{ state.overview.value.error.message }}</div>
    <div class="chips">
      <button
        v-if="redis"
        class="primary"
        :disabled="!!state.backingUp"
        @click="backupDatabase(session, instance, null)"
      >
        {{ t('db.backup.instance') }}
      </button>
      <button v-else class="chip" @click="setView(session, 'data')">
        <AppIcon name="grid" /><span>{{ t('db.view.data') }}</span>
      </button>
      <button class="chip" @click="setView(session, 'sql')">
        <AppIcon name="file-code" /><span>{{ t(redis ? 'db.open_cli' : 'db.open_sql') }}</span>
      </button>
    </div>
    <DbBackupLine :session="session" :backup="state.backup" />
  </SlotState>
</template>

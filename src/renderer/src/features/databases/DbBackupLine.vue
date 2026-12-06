<script setup lang="ts">
// The last backup made: its size and file on the server, to download.
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { sizeOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { downloadBackup } from './db-store'

defineProps<{ session: ServerSession; backup: { path: string; size: number } | null }>()
</script>

<template>
  <div v-if="backup" class="db-backup">
    <span><AppIcon name="archive" /></span>
    <div class="svc-main">
      <b>{{ t('db.backup.done', { size: sizeOf(backup.size) }) }}</b>
      <small class="dim" :title="backup.path">{{ backup.path }}</small>
    </div>
    <button class="chip" @click="downloadBackup(session, backup)">
      <AppIcon name="download" /><span>{{ t('db.backup.download') }}</span>
    </button>
  </div>
</template>

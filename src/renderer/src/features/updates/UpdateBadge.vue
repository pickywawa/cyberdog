<script setup lang="ts">
// The badge next to the version: a new version to download, downloading, ready to install.
import { t } from '../../i18n'
import { useUpdate } from './update-store'

const update = useUpdate()
</script>

<template>
  <button
    v-if="update.badgeShown && update.state"
    id="app-update"
    class="update-badge"
    type="button"
    :title="t('update.title', { version: update.state.version })"
    :disabled="update.state.state === 'downloading'"
    @click="update.act"
  >
    {{
      update.state.state === 'downloading'
        ? t('update.downloading', { percent: update.state.percent ?? 0 })
        : t('update.new')
    }}
  </button>
</template>

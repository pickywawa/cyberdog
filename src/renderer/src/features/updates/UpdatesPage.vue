<script setup lang="ts">
// Settings › Updates: download (or install) updates by themselves, and the state of the current one.
import { computed, onMounted } from 'vue'
import { t } from '../../i18n'
import { appVersion } from '../../layout/brand'
import SettingCheck from '../../ui/settings/SettingCheck.vue'
import type { SettingsDraft } from '../settings/settings-draft'
import { useUpdate } from './update-store'

const draft = defineModel<SettingsDraft>({ required: true })
const update = useUpdate()
onMounted(() => void update.load())

const state = computed(() => update.state ?? { state: 'current' })
/** where this copy can replace itself when Cyberdog quits, the setting reads "install automatically" */
const canAutoInstall = computed(() => !!update.state?.canAutoInstall)

const SUMMARY: Record<string, string> = {
  error: 'settings.update_error',
  downloading: 'settings.update_downloading',
  available: 'settings.update_available',
}

const summary = computed(() => {
  const current = state.value
  if (current.state === 'current') return t('settings.update_current', { version: 'v' + appVersion.value })
  if (current.state === 'ready')
    return t(current.installOnQuit ? 'settings.update_ready_quit' : 'settings.update_ready', {
      version: current.version,
    })
  return t(SUMMARY[current.state] ?? 'settings.update_available', {
    version: current.version,
    percent: current.percent ?? 0,
  })
})

const buttonLabel = computed(() => {
  if (state.value.state !== 'ready') return t('settings.update_download')
  return t(state.value.mode === 'install' ? 'settings.update_install' : 'settings.update_open')
})
</script>

<template>
  <SettingCheck
    v-model="draft.autoDownload"
    :title="t(canAutoInstall ? 'settings.update_auto_install' : 'settings.auto_download')"
    :help="t(canAutoInstall ? 'settings.update_auto_install_help' : 'settings.update_help')"
  />
  <div class="update-summary">{{ summary }}</div>
  <div v-if="state.notes" class="update-notes">{{ state.notes }}</div>
  <div class="update-actions">
    <button v-if="['available', 'ready'].includes(state.state)" type="button" class="primary" @click="update.act">
      {{ buttonLabel }}
    </button>
  </div>
</template>

<script setup lang="ts">
// Restore the connections at launch, and what happens when a server opens (each server can have its own choice).
import { computed } from 'vue'
import { t } from '../../../i18n'
import AppIcon from '../../../ui/AppIcon.vue'
import IconField from '../../../ui/settings/IconField.vue'
import SettingCheck from '../../../ui/settings/SettingCheck.vue'
import SettingField from '../../../ui/settings/SettingField.vue'
import { launchChoices, type LaunchKey } from '../../actions/launch'
import type { SettingsDraft } from '../settings-draft'

const draft = defineModel<SettingsDraft>({ required: true })
const emit = defineEmits<{ page: [name: string] }>()

/** the general actions; a chosen action that is gone stays, marked missing */
function options(key: LaunchKey): Array<[string, string]> {
  const list: Array<[string, string]> = launchChoices(null).map(action => [action.id, action.name])
  const value = draft.value[key]
  if (value && !list.some(([id]) => id === value)) list.push([value, t('launch.missing')])
  return [['', t('launch.none')], ...list]
}

const startOptions = computed(() => options('startAction'))
const termOptions = computed(() => options('termAction'))
</script>

<template>
  <SettingCheck
    v-model="draft.restoreConnections"
    :title="t('settings.restore_connections')"
    :help="t('settings.restore_help')"
  />
  <b class="settings-subtitle">{{ t('launch.title') }}</b>
  <SettingCheck
    v-model="draft.autoTerminal"
    :title="t('launch.auto_terminal')"
    :help="t('launch.auto_terminal_help')"
  />
  <SettingField :title="t('launch.start_action')" :help="t('launch.start_action_help')">
    <IconField icon="zap" select>
      <select v-model="draft.startAction" class="lsel full">
        <option v-for="[id, label] in startOptions" :key="id" :value="id">{{ label }}</option>
      </select>
    </IconField>
  </SettingField>
  <SettingField :title="t('launch.term_action')" :help="t('launch.term_action_help')">
    <IconField icon="terminal" select>
      <select v-model="draft.termAction" class="lsel full">
        <option v-for="[id, label] in termOptions" :key="id" :value="id">{{ label }}</option>
      </select>
    </IconField>
  </SettingField>
  <div class="settings-aside">{{ t('launch.per_server') }}</div>
  <div>
    <button type="button" class="chip" @click="emit('page', 'actions')">
      <span><AppIcon name="zap" /></span><span>{{ t('launch.see_actions') }}</span>
    </button>
  </div>
</template>

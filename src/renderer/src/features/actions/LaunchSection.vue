<script setup lang="ts">
// "When the server opens", for one server (this computer's settings): open a terminal, run an action, type an action
// in each new terminal. '' follows the general setting, 'none' turns it off for this server.
import type { LaunchPreferences } from '@shared/settings/types'
import type { PublicServer } from '@shared/servers/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import IconField from '../../ui/settings/IconField.vue'
import SettingCheck from '../../ui/settings/SettingCheck.vue'
import SettingField from '../../ui/settings/SettingField.vue'
import { useSettings } from '../settings/settings-store'
import { launchOptions } from './launch'

const props = defineProps<{ server: PublicServer | null }>()
const prefs = defineModel<LaunchPreferences>({ required: true })
const settings = useSettings()

/** termLog is optional in the preferences saved before it existed */
const logged = computed({
  get: () => !!prefs.value.termLog,
  set: value => (prefs.value.termLog = value),
})

const startOptions = computed(() => launchOptions(props.server, 'startAction', prefs.value.startAction))
const termOptions = computed(() => launchOptions(props.server, 'termAction', prefs.value.termAction))
const logHelp = computed(
  () => t('termlog.server_help') + (settings.settings.termLog ? ' ' + t('termlog.server_all') : ''),
)
const terminalHelp = computed(
  () => t('launch.auto_terminal_help') + (settings.settings.autoTerminal ? ' ' + t('launch.auto_terminal_all') : ''),
)
</script>

<template>
  <div class="launch-section">
    <h4>{{ t('launch.title') }}</h4>
    <SettingCheck v-model="prefs.autoTerminal" :title="t('launch.auto_terminal')" :help="terminalHelp" />
    <SettingCheck v-model="logged" :title="t('termlog.server')" :help="logHelp" />
    <SettingField :title="t('launch.start_action')" :help="t('launch.start_action_help')">
      <IconField icon="zap" select>
        <select v-model="prefs.startAction" class="lsel full">
          <option v-for="[value, label] in startOptions" :key="value" :value="value">{{ label }}</option>
        </select>
      </IconField>
    </SettingField>
    <SettingField :title="t('launch.term_action')" :help="t('launch.term_action_help')">
      <IconField icon="terminal" select>
        <select v-model="prefs.termAction" class="lsel full">
          <option v-for="[value, label] in termOptions" :key="value" :value="value">{{ label }}</option>
        </select>
      </IconField>
    </SettingField>
  </div>
</template>

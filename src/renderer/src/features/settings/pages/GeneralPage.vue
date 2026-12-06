<script setup lang="ts">
// Language, theme, and the folder of the configuration (not in the Mac App Store edition).
import { LANGS, t } from '../../../i18n'
import { api } from '../../../services/api'
import IconField from '../../../ui/settings/IconField.vue'
import SettingField from '../../../ui/settings/SettingField.vue'
import type { SettingsDraft } from '../settings-draft'
import { THEME_IDS } from '../theme'

const draft = defineModel<SettingsDraft>({ required: true })

async function browse(): Promise<void> {
  const dir = await api.invoke('settings:pick-config')
  if (dir) draft.value.configPath = dir
}
/** the Mac App Store edition keeps its configuration in its container */
const configPathShown = !__MAS__
</script>

<template>
  <SettingField :title="t('settings.lang')">
    <IconField icon="globe" select>
      <select v-model="draft.lang" class="lsel full">
        <option v-for="(label, code) in LANGS" :key="code" :value="code">{{ label }}</option>
      </select>
    </IconField>
  </SettingField>
  <SettingField :title="t('settings.theme')">
    <IconField icon="palette" select>
      <select v-model="draft.theme" class="lsel full">
        <option v-for="id in THEME_IDS" :key="id" :value="id">{{ t('theme.' + id) }}</option>
      </select>
    </IconField>
  </SettingField>
  <SettingField v-if="configPathShown" :title="t('settings.config_path')" :help="t('settings.config_help')">
    <IconField icon="folder">
      <input v-model="draft.configPath" type="text" :placeholder="t('settings.config_path_ph')" spellcheck="false" />
      <template #trailing>
        <button type="button" class="se-trail" @click="browse">{{ t('settings.browse') }}</button>
      </template>
    </IconField>
  </SettingField>
</template>

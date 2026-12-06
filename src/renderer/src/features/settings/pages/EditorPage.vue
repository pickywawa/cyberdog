<script setup lang="ts">
// The editor that opens files (Cyberdog's own, the system's, or an application) and the options of the internal one.
import type { ExternalApp } from '@shared/settings/types'
import { onMounted, ref, watch } from 'vue'
import { t } from '../../../i18n'
import { api } from '../../../services/api'
import IconField from '../../../ui/settings/IconField.vue'
import SettingCheck from '../../../ui/settings/SettingCheck.vue'
import SettingField from '../../../ui/settings/SettingField.vue'
import type { SettingsDraft } from '../settings-draft'

const OTHER = '__other__'
const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20]

const draft = defineModel<SettingsDraft>({ required: true })
const apps = ref<ExternalApp[]>([])
const chosen = ref(draft.value.defaultEditor)

const options = (): Array<[string, string]> => {
  const list: Array<[string, string]> = [
    ['internal', t('editor.internal')],
    ['system', t('settings.editor_system')],
    ...apps.value.map(app => [app.target, app.label] as [string, string]),
  ]
  if (!list.some(([value]) => value === draft.value.defaultEditor))
    list.push([draft.value.defaultEditor, draft.value.defaultEditor])
  return [...list, [OTHER, t('settings.editor_other')]]
}

onMounted(async () => {
  apps.value = await api.invoke('apps:list').catch(() => [])
})

watch(chosen, async value => {
  if (value !== OTHER) {
    draft.value.defaultEditor = value
    return
  }
  const target = await api.invoke('apps:pick')
  if (target) draft.value.defaultEditor = target
  chosen.value = draft.value.defaultEditor
})
</script>

<template>
  <SettingField :title="t('settings.editor')" :help="t('settings.editor_help')">
    <IconField icon="file-code" select>
      <select v-model="chosen" class="lsel full">
        <option v-for="[value, label] in options()" :key="value" :value="value">{{ label }}</option>
      </select>
    </IconField>
  </SettingField>
  <b class="settings-subtitle">{{ t('editor.internal') }}</b>
  <SettingCheck v-model="draft.editorWrap" :title="t('editor.wrap')" />
  <SettingCheck v-model="draft.editorMinimap" :title="t('editor.minimap')" />
  <SettingField :title="t('editor.font_size')">
    <IconField icon="edit" select narrow>
      <select v-model.number="draft.editorFontSize" class="lsel">
        <option v-for="n in FONT_SIZES" :key="n" :value="n">{{ n }} px</option>
      </select>
    </IconField>
  </SettingField>
</template>

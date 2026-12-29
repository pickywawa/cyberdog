<script setup lang="ts">
// The terminals: the lines they keep, what a right click does, and their logs (for every server here, for one in its
// Behaviour page; the folder is chosen only here, not in the Mac App Store edition, which keeps them in its container).
import { onMounted, ref } from 'vue'
import { t } from '../../../i18n'
import { api } from '../../../services/api'
import IconField from '../../../ui/settings/IconField.vue'
import SettingCheck from '../../../ui/settings/SettingCheck.vue'
import SettingField from '../../../ui/settings/SettingField.vue'
import type { SettingsDraft } from '../settings-draft'

const draft = defineModel<SettingsDraft>({ required: true })

const folderShown = !__MAS__
const SCROLLBACK_CHOICES = [1000, 5000, 10000, 25000, 50000, 100000]
/** the folder used when none is chosen */
const defaultLogFolder = ref('')

async function browseLogs(): Promise<void> {
  const dir = await api.invoke('termlog:pick-folder')
  if (dir) draft.value.termLogDir = dir
}

onMounted(async () => {
  if (draft.value.termLogDir) return
  defaultLogFolder.value = await api.invoke('termlog:folder').catch(() => '')
})
</script>

<template>
  <SettingField :title="t('term.scrollback')" :help="t('term.scrollback_help')">
    <IconField icon="terminal" select narrow>
      <select v-model.number="draft.termScrollback" class="lsel">
        <option v-for="n in SCROLLBACK_CHOICES" :key="n" :value="n">{{ n.toLocaleString() }}</option>
      </select>
    </IconField>
  </SettingField>
  <SettingCheck
    v-model="draft.termRightClickPaste"
    :title="t('term.right_click_paste')"
    :help="t('term.right_click_paste_help')"
  />
  <SettingCheck v-model="draft.termLog" :title="t('termlog.all')" :help="t('termlog.all_help')" />
  <SettingField v-if="folderShown" :title="t('termlog.folder')" :help="t('termlog.folder_help')">
    <IconField icon="folder">
      <input v-model="draft.termLogDir" type="text" :placeholder="defaultLogFolder" spellcheck="false" />
      <template #trailing>
        <button type="button" class="se-trail" @click="browseLogs">{{ t('settings.browse') }}</button>
      </template>
    </IconField>
  </SettingField>
</template>

<script setup lang="ts">
// The explorer and the transfers.
import { t } from '../../../i18n'
import IconField from '../../../ui/settings/IconField.vue'
import SettingCheck from '../../../ui/settings/SettingCheck.vue'
import SettingField from '../../../ui/settings/SettingField.vue'
import type { SettingsDraft } from '../settings-draft'

defineProps<{ page: 'explorer' | 'transfers' }>()
const draft = defineModel<SettingsDraft>({ required: true })
</script>

<template>
  <SettingCheck
    v-if="page === 'explorer'"
    v-model="draft.showLocalPane"
    :title="t('settings.local_pane')"
    :help="t('settings.local_pane_help')"
  />
  <SettingField v-else :title="t('settings.max_transfers')" :help="t('settings.max_transfers_help')">
    <IconField icon="sync" select narrow>
      <select v-model.number="draft.maxTransfers" class="lsel">
        <option v-for="n in 10" :key="n" :value="n">{{ n }}</option>
      </select>
    </IconField>
  </SettingField>
</template>

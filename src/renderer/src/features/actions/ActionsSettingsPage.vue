<script setup lang="ts">
// Settings › Actions: the actions of every server (those of one server are added from its Actions view).
import { ref } from 'vue'
import { t } from '../../i18n'
import ActionsList from './ActionsList.vue'
import ActionsTools from './ActionsTools.vue'

const help = ref(false)
</script>

<template>
  <div class="settings-actions-head">
    <div class="note">{{ t('settings.actions_help') }}</div>
    <span class="rp-actions"><ActionsTools v-model:help="help" :server="null" /></span>
  </div>
  <div class="rp-body settings-actions">
    <ActionsList :session="null" :help="help" />
  </div>
</template>

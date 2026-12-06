<script setup lang="ts">
// The buttons of the actions: the help, a new action, import and export.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { editAction, exportActions, importActions } from './actions-manage'

defineProps<{ server: PublicServer | null }>()
const help = defineModel<boolean>('help', { required: true })
</script>

<template>
  <button class="ib" :class="{ on: help }" :title="t('qa.help')" @click="help = !help"><AppIcon name="info" /></button>
  <button class="ib" :title="t('qa.add')" @click="editAction(null, server)"><AppIcon name="plus" /></button>
  <button class="ib" :title="t('qa.import')" @click="importActions"><AppIcon name="download" /></button>
  <button class="ib" :title="t('qa.export')" @click="exportActions"><AppIcon name="upload" /></button>
</template>

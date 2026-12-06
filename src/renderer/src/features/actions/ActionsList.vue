<script setup lang="ts">
// The quick actions: those of the server tab's server first then the general ones (with a run button each), or only
// the general ones in the settings. The help is shown with no action yet, or on demand.
import type { QuickAction } from '@shared/servers/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { useAccount } from '../workspace/account-store'
import { runAction } from './action-run'
import ActionsHelp from './ActionsHelp.vue'
import { canEdit, deleteAction, editAction } from './actions-manage'
import { useQuickActions } from './actions-store'
import { actionFor } from './launch'

const props = defineProps<{ session: ServerSession | null; help: boolean }>()

const store = useQuickActions()
const account = useAccount()

const shown = computed(() => {
  const server = props.session?.server
  if (!server) return store.actions.filter(action => !action.serverId)
  return store.actions
    .filter(action => actionFor(action, server))
    .sort((a, b) => Number(!!b.serverId) - Number(!!a.serverId))
})

const preview = (action: QuickAction): string =>
  action.script
    .split('\n')
    .filter(line => line.trim())
    .slice(0, 3)
    .join('\n')

const scope = (action: QuickAction): string => (action.serverId ? t('qa.this_server') : account.scopeName(action))
const add = () => editAction(null, props.session?.server ?? null)
</script>

<template>
  <div v-if="!shown.length" class="qa-empty">
    <span><AppIcon name="zap" /></span>
    <p>{{ t('qa.empty') }}</p>
    <button class="primary" @click="add">{{ t('qa.add') }}</button>
  </div>
  <ActionsHelp v-if="!shown.length || help" />
  <div v-for="action in shown" :key="action.id" class="qa-card" data-testid="action-card">
    <div class="qa-head">
      <b>{{ action.name }}</b>
      <small class="dim">{{ scope(action) }}</small>
      <span class="qa-btns">
        <template v-if="session">
          <button class="ib accent" :title="t('qa.run')" data-testid="action-run" @click="runAction(session, action)">
            <AppIcon name="play" />
          </button>
          <button class="ib" :title="t('qa.run_all')" @click="runAction(session, action, { all: true })">
            <AppIcon name="grid" />
          </button>
        </template>
        <template v-if="canEdit(action)">
          <button class="ib" :title="t('qa.edit')" @click="editAction(action, session?.server ?? null)">
            <AppIcon name="pencil" />
          </button>
          <button class="ib" :title="t('qa.delete')" @click="deleteAction(action)"><AppIcon name="trash" /></button>
        </template>
      </span>
    </div>
    <pre class="qa-prev">{{ preview(action) }}</pre>
  </div>
</template>

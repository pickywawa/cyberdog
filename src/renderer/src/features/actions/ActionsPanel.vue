<script setup lang="ts">
// The Actions view of a server tab: its actions and the general ones, then the results of the runs.
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import { actionsViewOf } from './action-run'
import ActionResults from './ActionResults.vue'
import ActionsList from './ActionsList.vue'
import ActionsTools from './ActionsTools.vue'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const view = actionsViewOf(props.session)
</script>

<template>
  <PanelLayout>
    <template #actions>
      <ActionsTools v-model:help="view.help" :server="session.server" />
    </template>
    <ActionsList :session="session" :help="view.help" />
    <ActionResults :view="view" />
  </PanelLayout>
</template>

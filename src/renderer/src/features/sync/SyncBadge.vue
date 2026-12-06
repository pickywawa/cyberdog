<script setup lang="ts">
// On the path bar of a synchronized folder of the server: its state; a click opens the Sync panel.
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { Pane } from '../explorer/pane'
import { sessionOfPane } from '../server-tab/open-server'
import { openPanel } from '../server-views'
import { isLive, pairAt, stateText } from './sync-pairs'
import { syncPairs } from './sync-store'

const props = defineProps<{ pane: Pane }>()

const pair = computed(() =>
  props.pane.local ? undefined : pairAt(syncPairs.value, props.pane.server.id, props.pane.path),
)
const title = computed(() =>
  pair.value ? `${t('sync.badge', { local: pair.value.local })} — ${stateText(pair.value, t)}` : '',
)

function showPanel(): void {
  const session = sessionOfPane(props.pane)
  if (session) openPanel(session, 'sync')
}
</script>

<template>
  <button
    v-if="pair"
    type="button"
    class="ib sync-badge"
    :class="{ on: isLive(pair), err: pair.state === 'error' }"
    :title="title"
    @click.stop="showPanel"
  >
    <AppIcon name="sync" />
  </button>
</template>

<script setup lang="ts">
// The terminals under the explorers of a server tab.
import { watch } from 'vue'
import type { ServerSession } from '../server-tab/server-session'
import { dockOf, setTerminalOpen } from './server-terminals'
import TerminalDock from './TerminalDock.vue'

const props = defineProps<{ session: ServerSession }>()

const dock = dockOf(props.session)
watch(
  () => dock.panes.length > 0,
  open => setTerminalOpen(props.session, open),
)
</script>

<template>
  <TerminalDock :dock="dock" />
</template>

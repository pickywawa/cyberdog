<script setup lang="ts">
// A tab of terminals of this computer only, without any server.
import { onMounted } from 'vue'
import { useTabs } from '../tabs/tabs-store'
import { openTerminal, type TerminalDock as Dock } from './terminal-dock'
import TerminalDock from './TerminalDock.vue'

const props = defineProps<{ dock: Dock; tabId: string }>()

onMounted(() => openTerminal(props.dock, { kind: 'local' }))
</script>

<template>
  <div class="pane ws localterm">
    <TerminalDock :dock="dock" full @close="useTabs().close(tabId)" />
  </div>
</template>

<script setup lang="ts">
// A server tab: its explorers (two side by side with a divider), the connection loader while the first folder loads,
// and what the other features add (the terminal under the explorers, the panels and the tool bar beside them).
import { computed, ref } from 'vue'
import connectionDog from '../../assets/icon.svg'
import { t } from '../../i18n'
import { startResize } from '../../ui/resize'
import ExplorerPane from '../explorer/ExplorerPane.vue'
import { serverTarget } from '../servers/server-labels'
import { focusPane, toggleLocal, toggleSplit, type ServerSession } from './server-session'
import { serverTabParts } from './server-tab-parts'

const props = defineProps<{ session: ServerSession; tabId: string; active: boolean }>()

const explorers = ref<HTMLElement>()
/** the width of the first explorer once the divider is dragged */
const firstWidth = ref<number | null>(null)
const split = computed(() => props.session.panes.length > 1)
const localShown = computed(() => props.session.panes.some(pane => pane.local))

function resizePanes(event: MouseEvent): void {
  const first = explorers.value?.firstElementChild as HTMLElement | null
  startResize(event, {
    min: 240,
    max: () => (explorers.value?.offsetWidth ?? 480) - 240,
    get: () => first?.offsetWidth ?? 0,
    set: width => (firstWidth.value = width),
  })
}

const paneStyle = (index: number) =>
  split.value && index === 0 && firstWidth.value ? { flex: `0 0 ${firstWidth.value}px` } : undefined
</script>

<template>
  <div class="pane ws">
    <div class="ws-main" :class="{ opening: session.opening }" :aria-busy="session.opening">
      <div ref="explorers" class="explorers">
        <template v-for="(pane, index) in session.panes" :key="pane.id">
          <div v-if="index > 0" class="pane-rz" @mousedown="resizePanes"></div>
          <ExplorerPane
            :pane="pane"
            :split="split"
            :active="pane === session.active"
            :local-shown="localShown"
            :style="paneStyle(index)"
            @focus="focusPane(session, pane)"
            @split="toggleSplit(session, pane)"
            @local="toggleLocal(session)"
          />
        </template>
      </div>
      <component :is="part" v-for="(part, index) in serverTabParts.dock" :key="index" :session="session" />
      <div v-if="session.opening" class="connection-loader" role="status" aria-live="polite">
        <img class="connection-dog" :src="connectionDog" alt="" />
        <b>{{ t('srv.opening') }}</b>
        <small>{{ session.server.name }} · {{ serverTarget(session.server) }}</small>
      </div>
    </div>
    <component
      :is="part"
      v-for="(part, index) in serverTabParts.side"
      :key="index"
      :session="session"
      :active="active"
    />
  </div>
</template>

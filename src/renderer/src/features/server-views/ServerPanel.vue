<script setup lang="ts">
// The panel open beside the explorers of a server tab, resizable from its left edge: one width for every panel,
// another for the wide ones (editor, databases), both remembered.
import { computed, provide, ref } from 'vue'
import { t } from '../../i18n'
import { saveSize, setSizeVariable, startResize } from '../../ui/resize'
import type { ServerSession } from '../server-tab/server-session'
import { PANEL_CONTEXT } from './panel-context'
import { closePanel, panelOf } from './panel-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const frame = ref<HTMLElement>()
const view = computed(() => panelOf(props.session))
const widthKey = (): string => (view.value?.wide ? 'epw' : 'rpw')

provide(PANEL_CONTEXT, {
  get title() {
    return view.value ? t(view.value.title) : ''
  },
  close: () => closePanel(props.session),
})

function resize(event: MouseEvent): void {
  startResize(event, {
    dir: -1,
    min: 290,
    max: () => Math.max(290, innerWidth - (view.value?.wide ? 420 : 560)),
    get: () => frame.value?.offsetWidth ?? 0,
    set: width => setSizeVariable(widthKey(), width),
    done: () => saveSize(widthKey(), frame.value?.offsetWidth ?? 0),
  })
}
</script>

<template>
  <div v-if="view" ref="frame" class="rpanel" :class="{ wide: view.wide }" :data-panel="view.key">
    <div class="rz rz-left" @mousedown="resize"></div>
    <component :is="view.panel" :key="view.key" :session="session" :active="active" />
  </div>
</template>

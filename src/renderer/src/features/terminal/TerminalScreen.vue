<script setup lang="ts">
// The screen of a terminal pane: opens its xterm, follows the size of the pane, then starts the session.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { keepSelection, rightClick } from './terminal-clipboard'
import { connect, focusTerminal, type TerminalDock, type TerminalPane } from './terminal-dock'

const props = defineProps<{ dock: TerminalDock; pane: TerminalPane }>()

const screen = ref<HTMLElement>()
let observer: ResizeObserver | undefined

const fit = () => {
  if (screen.value?.offsetParent) props.pane.fit.fit()
}

onMounted(() => {
  if (!screen.value) return
  const { term } = props.pane
  term.open(screen.value)
  fit()
  observer = new ResizeObserver(fit)
  observer.observe(screen.value)
  term.textarea?.addEventListener('focus', () => focusTerminal(props.dock, props.pane))
  term.focus()
  void connect(props.dock, props.pane)
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="screen"
    class="term-screen"
    @mousedown.capture="keepSelection(pane, $event)"
    @contextmenu.capture="rightClick(pane, $event)"
  ></div>
</template>

<script setup lang="ts">
// The window's context menu (#menu), kept inside the window and flipped near the right edge.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MenuList from './MenuList.vue'
import { hideMenu, menuState } from './menu'

const MARGIN = 8
/** room needed on the right for a submenu */
const SUBMENU_ROOM = 460

const element = ref<HTMLElement>()
const position = ref({ left: '0px', top: '0px' })
const flipped = computed(() => menuState.x > innerWidth - SUBMENU_ROOM)

const clamp = (value: number, max: number): number => Math.max(MARGIN, Math.min(value, max))

async function place(): Promise<void> {
  await nextTick()
  const menu = element.value
  if (!menu) return
  const y = menuState.up ? menuState.y - menu.offsetHeight : menuState.y
  position.value = {
    left: clamp(menuState.x, innerWidth - menu.offsetWidth - MARGIN) + 'px',
    top: clamp(y, innerHeight - menu.offsetHeight - MARGIN) + 'px',
  }
}

watch(() => [menuState.open, menuState.items, menuState.x, menuState.y], place)

function closeOutside(event: MouseEvent): void {
  if (!(event.target instanceof Element) || !event.target.closest('#menu')) hideMenu()
}
function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') hideMenu()
}

onMounted(() => {
  addEventListener('mousedown', closeOutside)
  addEventListener('keydown', closeOnEscape)
  addEventListener('blur', hideMenu)
})
onBeforeUnmount(() => {
  removeEventListener('mousedown', closeOutside)
  removeEventListener('keydown', closeOnEscape)
  removeEventListener('blur', hideMenu)
})
</script>

<template>
  <div v-if="menuState.open" id="menu" ref="element" :class="{ flip: flipped }" :style="position">
    <MenuList :items="menuState.items" />
  </div>
</template>

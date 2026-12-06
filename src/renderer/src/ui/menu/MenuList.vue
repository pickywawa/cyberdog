<script setup lang="ts">
// One level of the context menu; a submenu is another MenuList, filled when the pointer reaches its item.
import { reactive } from 'vue'
import AppIcon from '../AppIcon.vue'
import { hideMenu, tidy, type MenuEntry, type MenuItem } from './menu'

defineProps<{ items: MenuEntry[] }>()

const submenus = reactive(new Map<MenuItem, MenuEntry[]>())

async function fillSubmenu(item: MenuItem): Promise<void> {
  if (!item.children || submenus.has(item)) return
  submenus.set(item, tidy(await item.children()))
}

function choose(item: MenuItem): void {
  if (item.disabled || item.children) return
  hideMenu()
  item.run?.()
}

const swatchStyle = (swatch: readonly [string, string]) => ({
  background: `linear-gradient(135deg, ${swatch[0]} 50%, ${swatch[1]} 50%)`,
})
</script>

<template>
  <template v-for="(item, index) in items" :key="index">
    <hr v-if="item === '-'" />
    <div
      v-else
      class="mi"
      :class="{ danger: item.danger, disabled: item.disabled, sub: !!item.children }"
      @mouseenter="fillSubmenu(item)"
      @click.stop="choose(item)"
    >
      <span v-if="item.swatch" class="sw" :style="swatchStyle(item.swatch)"></span>
      <span v-else class="mi-ic"><AppIcon v-if="item.icon" :name="item.icon" /></span>
      <span class="mi-t">{{ item.label }}</span>
      <kbd v-if="item.hint" class="mi-k">{{ item.hint }}</kbd>
      <span class="mi-chk"><AppIcon v-if="item.checked" name="check" /></span>
      <div v-if="item.children" class="submenu">
        <MenuList :items="submenus.get(item) ?? []" />
      </div>
    </div>
  </template>
</template>

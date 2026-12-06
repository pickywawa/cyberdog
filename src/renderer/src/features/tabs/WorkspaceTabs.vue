<script setup lang="ts">
// The tab strip at the top of the window (#tabs); a middle click closes a tab.
import AppIcon from '../../ui/AppIcon.vue'
import { useTabs } from './tabs-store'

const tabs = useTabs()

function closeOnMiddleClick(event: MouseEvent, id: string): void {
  if (event.button === 1) void tabs.close(id)
}
</script>

<template>
  <div id="tabs">
    <div
      v-for="tab in tabs.tabs"
      :key="tab.id"
      class="tab"
      :class="{ active: tab.id === tabs.activeId }"
      :title="tab.title ?? tab.name"
      @click="tabs.activate(tab.id)"
      @auxclick="closeOnMiddleClick($event, tab.id)"
    >
      <span style="display: inline-flex"><AppIcon :name="tab.icon" /></span>
      <span class="t">{{ tab.name }}</span>
      <span class="x" @click.stop="tabs.close(tab.id)"><AppIcon name="x" /></span>
    </div>
  </div>
</template>

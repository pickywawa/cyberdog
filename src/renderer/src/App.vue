<script setup lang="ts">
// The window: the sidebar, the tabs and their views (or the welcome screen), the account button, and the layers
// shared by every feature (menu, dialogs, toast).
import DialogHost from './ui/dialogs/DialogHost.vue'
import ContextMenu from './ui/menu/ContextMenu.vue'
import ToastHost from './ui/ToastHost.vue'
import AppSidebar from './layout/AppSidebar.vue'
import EmptyState from './layout/EmptyState.vue'
import { headerButtons } from './layout/header-buttons'
import { useTabs } from './features/tabs/tabs-store'
import WorkspaceTabs from './features/tabs/WorkspaceTabs.vue'

const tabs = useTabs()
</script>

<template>
  <AppSidebar />
  <main>
    <div class="workspace-menu">
      <WorkspaceTabs />
      <nav class="workspace-actions" aria-label="Account">
        <component :is="button" v-for="(button, index) in headerButtons" :key="index" />
      </nav>
    </div>
    <div id="panes">
      <EmptyState v-if="!tabs.tabs.length" />
      <component
        :is="tab.view"
        v-for="tab in tabs.tabs"
        v-show="tab.id === tabs.activeId"
        :key="tab.id"
        v-bind="tab.props"
        :tab-id="tab.id"
        :active="tab.id === tabs.activeId"
      />
    </div>
  </main>
  <ContextMenu />
  <DialogHost />
  <ToastHost />
</template>

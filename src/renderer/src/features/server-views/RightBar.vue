<script setup lang="ts">
// The bar at the right of a server tab: a button per view (panel or terminal), labels when expanded, and the
// customization of its order and of the views it shows.
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import {
  barState,
  barViews,
  isHidden,
  resetBarLayout,
  toggleConfiguring,
  toggleExpanded,
  toggleHidden,
} from './bar-layout'
import { closePanelEverywhere, isOn, runView } from './panel-state'
import { useBarDrag } from './use-bar-drag'
import { viewOf, type ServerView } from './views'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const drag = useBarDrag()
const configurable = (view: ServerView): boolean => barState.configuring && !view.fixed

const items = computed(() => {
  const views = barViews(props.session)
  const order = drag.order.value
  if (!order) return views
  const moved = order.map(viewOf).filter((view): view is ServerView => !!view)
  return [...views.filter(view => view.fixed), ...moved]
})

function click(view: ServerView): void {
  if (!barState.configuring) return runView(view, props.session)
  if (!view.fixed && toggleHidden(view.key)) closePanelEverywhere(view.key)
}

function startDrag(event: DragEvent, view: ServerView): void {
  if (!configurable(view)) return event.preventDefault()
  const shown = items.value.filter(item => !item.fixed).map(item => item.key)
  drag.start(event, view.key, shown)
}

const viewClass = (view: ServerView) => ({
  on: !barState.configuring && isOn(view, props.session),
  off: barState.configuring && isHidden(view.key),
  dragging: drag.dragging.value === view.key,
})
</script>

<template>
  <TransitionGroup
    tag="nav"
    name="rbar"
    class="rbar"
    :class="{ expanded: barState.expanded || barState.configuring, config: barState.configuring }"
    :aria-label="t('bar.views')"
    @dragover="drag.overBar"
    @drop="drag.drop"
  >
    <button
      key="toggle"
      class="ib rbar-toggle"
      :title="t(barState.expanded ? 'bar.collapse' : 'bar.expand')"
      :aria-expanded="barState.expanded"
      @click="toggleExpanded"
    >
      <AppIcon name="chevron-right" /><span class="rbar-label">{{ t('bar.collapse') }}</span>
    </button>
    <small v-if="barState.configuring" key="hint" class="rbar-hint dim">{{ t('bar.config_hint') }}</small>
    <button
      v-for="view in items"
      :key="view.key"
      class="ib"
      :class="viewClass(view)"
      :title="t(view.title)"
      :data-testid="'view-button-' + view.key"
      :draggable="configurable(view)"
      :aria-pressed="barState.configuring ? !isHidden(view.key) : undefined"
      @click="click(view)"
      @dragstart="startDrag($event, view)"
      @dragover="drag.over($event, view.key)"
      @dragend="drag.end"
    >
      <span v-if="configurable(view)" class="rbar-grip"><AppIcon name="grip" /></span>
      <AppIcon :name="view.icon" />
      <span class="rbar-label">{{ t(view.title) }}</span>
      <span v-if="configurable(view)" class="rbar-eye">
        <AppIcon :name="isHidden(view.key) ? 'eye-off' : 'eye'" />
      </span>
    </button>
    <span key="spacer" class="rbar-spacer"></span>
    <button v-if="barState.configuring" key="reset" class="rbar-reset" @click="resetBarLayout">
      {{ t('bar.reset') }}
    </button>
    <button
      key="config"
      class="ib rbar-config"
      :class="{ accent: barState.configuring }"
      :title="t(barState.configuring ? 'bar.done' : 'bar.customize')"
      @click="toggleConfiguring"
    >
      <AppIcon :name="barState.configuring ? 'check' : 'sliders'" />
      <span class="rbar-label">{{ t(barState.configuring ? 'bar.done' : 'bar.customize') }}</span>
    </button>
  </TransitionGroup>
</template>

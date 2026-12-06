<script setup lang="ts">
// The buttons of a resource; in its view, the logs already shown are left out.
import type { KubeItem } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { actionsOf, type KubeAction } from './kube-items'
import { busyKey, kubeOf, podShell, runKubeAction, scaleWorkload, showKubeLogs, showKubeText } from './kube-state'

const props = defineProps<{ session: ServerSession; item: KubeItem; inView?: boolean }>()

const state = kubeOf(props.session)
const ICONS: Record<KubeAction, string> = {
  shell: 'terminal',
  logs: 'scroll',
  describe: 'info',
  scale: 'sliders',
  restart: 'refresh',
  delete: 'refresh',
}
const actions = computed(() => actionsOf(props.item).filter(action => !(props.inView && action === 'logs')))
const busy = computed(() => state.busy.has(busyKey(props.item)))

const disabled = (action: KubeAction): boolean =>
  busy.value || (action === 'shell' && props.item.type === 'pod' && props.item.status !== 'Running')

function run(action: KubeAction): void {
  const { session, item } = props
  if (action === 'shell' && item.type === 'pod') {
    const view = state.view
    podShell(session, item, view?.type === 'logs' && view.item.name === item.name ? view.container : undefined)
  } else if (action === 'logs') showKubeLogs(session, item)
  else if (action === 'describe') void showKubeText(session, item)
  else if (action === 'scale') void scaleWorkload(session, item)
  else if (action === 'restart' || action === 'delete') void runKubeAction(session, item, action)
}
</script>

<template>
  <span class="svc-btns">
    <button
      v-for="action in actions"
      :key="action"
      class="ib"
      :title="t('kube.' + action)"
      :disabled="disabled(action)"
      @click.stop="run(action)"
    >
      <AppIcon :name="ICONS[action]" />
    </button>
  </span>
</template>

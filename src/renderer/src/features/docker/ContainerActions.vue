<script setup lang="ts">
// The actions of a container whose logs are shown: by its state, recreate (Compose only), a shell, inspect.
import type { DockerContainer } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { containerShell, dockerOf, inspect, runContainerAction, type ContainerAction } from './docker-state'

const props = defineProps<{ session: ServerSession; container: DockerContainer }>()

const busy = computed(() => dockerOf(props.session).busy.has(props.container.name))

type ActionButton = [icon: string, title: string, action: ContainerAction]

const START: ActionButton[] = [['play', 'svc.start', 'start']]
const BY_STATE: Record<string, ActionButton[]> = {
  running: [
    ['refresh', 'svc.restart', 'restart'],
    ['pause', 'docker.pause', 'pause'],
    ['stop', 'svc.stop', 'stop'],
  ],
  paused: [
    ['play', 'docker.unpause', 'unpause'],
    ['stop', 'svc.stop', 'stop'],
  ],
}
const actions = computed(() => BY_STATE[props.container.state] ?? START)
const act = (action: ContainerAction): Promise<void> => runContainerAction(props.session, props.container, action)
</script>

<template>
  <span class="dk-acts">
    <button
      v-for="[icon, title, action] in actions"
      :key="action"
      class="ib"
      :title="t(title)"
      :disabled="busy"
      @click="act(action)"
    >
      <AppIcon :name="icon" />
    </button>
    <button
      class="ib"
      :title="t(container.compose ? 'docker.recreate' : 'docker.not_compose')"
      :disabled="busy || !container.compose"
      @click="act('recreate')"
    >
      <AppIcon name="recreate" />
    </button>
    <span class="sep"></span>
    <button
      class="ib"
      :title="t('docker.shell')"
      :disabled="container.state !== 'running'"
      @click="containerShell(session, container)"
    >
      <AppIcon name="terminal" />
    </button>
    <button
      class="ib"
      :title="t('docker.inspect')"
      @click="inspect(session, 'container', container.name, container.name)"
    >
      <AppIcon name="info" />
    </button>
  </span>
</template>

<script setup lang="ts">
// Containers (running first, with their CPU and memory) or images; a click shows the logs of a container or the
// inspection of an image.
import type { DockerContainer, DockerImage } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { levelOf } from '../dashboard/health'
import type { ServerSession } from '../server-tab/server-session'
import {
  dockerOf,
  inspect,
  runContainerAction,
  showContainerLogs,
  showDockerTab,
  sortContainers,
  stateLevel,
  type DockerTab,
} from './docker-state'

const props = defineProps<{ session: ServerSession }>()

const state = dockerOf(props.session)
const TABS: Array<[DockerTab, string, string]> = [
  ['containers', 'box', 'docker.tab.containers'],
  ['images', 'archive', 'docker.tab.images'],
]
const containers = computed(() => sortContainers(state.containers))
const imageName = (image: DockerImage): string => (image.repo === '<none>' ? image.id : `${image.repo}:${image.tag}`)
const memoryText = (container: DockerContainer): string =>
  `RAM ${(container.mem ?? 0).toFixed(1)}%${container.memUsage ? ' · ' + container.memUsage.split(' / ')[0] : ''}`
</script>

<template>
  <div class="seg">
    <button
      v-for="[key, icon, label] in TABS"
      :key="key"
      :class="{ on: state.tab === key }"
      @click="showDockerTab(session, key)"
    >
      <AppIcon :name="icon" /><span>{{ t(label) }}</span>
    </button>
  </div>
  <div v-if="state.error" class="msg small err">{{ state.error }}</div>
  <div v-else-if="!state.loaded" class="msg small">{{ t('dash.checking') }}</div>
  <template v-else-if="state.tab === 'images'">
    <div v-if="!state.images.length" class="msg small">{{ t('docker.no_images') }}</div>
    <div
      v-for="image in state.images"
      :key="image.id + image.repo + image.tag"
      class="dk click"
      :title="t('docker.inspect')"
      @click="inspect(session, 'image', image.id, imageName(image))"
    >
      <span class="dk-ic"><AppIcon name="archive" /></span>
      <div class="svc-main">
        <b>{{ imageName(image) }}</b>
        <small class="dim">{{ image.id }} · {{ image.created }}</small>
      </div>
      <span class="mchip lv-idle">{{ image.size }}</span>
    </div>
  </template>
  <template v-else>
    <div v-if="!containers.length" class="msg small">{{ t('docker.none') }}</div>
    <div
      v-for="container in containers"
      :key="container.id"
      class="dk click"
      :title="t('docker.logs')"
      @click="showContainerLogs(session, container)"
    >
      <span class="dot" :class="'lv-' + stateLevel(container.state)" :title="container.state"></span>
      <div class="svc-main">
        <b>{{ container.name }}</b>
        <small class="dim">{{ container.image }} · {{ container.status }}</small>
        <span v-if="container.state === 'running' && container.cpu != null" class="dk-res">
          <span class="mchip" :class="'lv-' + levelOf(container.cpu, 70, 90)">CPU {{ container.cpu.toFixed(1) }}%</span>
          <span class="mchip" :class="'lv-' + levelOf(container.mem ?? 0, 70, 90)">{{ memoryText(container) }}</span>
        </span>
      </div>
      <span class="svc-btns" @click.stop>
        <button
          class="ib"
          :title="t('docker.inspect')"
          :disabled="state.busy.has(container.name)"
          @click="inspect(session, 'container', container.id, container.name)"
        >
          <AppIcon name="info" />
        </button>
        <template v-if="container.state === 'running'">
          <button
            class="ib"
            :title="t('svc.restart')"
            :disabled="state.busy.has(container.name)"
            @click="runContainerAction(session, container, 'restart')"
          >
            <AppIcon name="refresh" />
          </button>
          <button
            class="ib"
            :title="t('svc.stop')"
            :disabled="state.busy.has(container.name)"
            @click="runContainerAction(session, container, 'stop')"
          >
            <AppIcon name="stop" />
          </button>
        </template>
        <button
          v-else
          class="ib"
          :title="t(container.state === 'paused' ? 'docker.unpause' : 'svc.start')"
          :disabled="state.busy.has(container.name)"
          @click="runContainerAction(session, container, container.state === 'paused' ? 'unpause' : 'start')"
        >
          <AppIcon name="play" />
        </button>
      </span>
    </div>
  </template>
</template>

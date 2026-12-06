<script setup lang="ts">
// The Docker panel: the list, or a view opened from it (logs of a container, an inspection) with a way back.
import { onBeforeUnmount } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { LogViewer } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import ContainerActions from './ContainerActions.vue'
import { closeDockerView, dockerOf, pollDocker, stateLevel } from './docker-state'
import DockerList from './DockerList.vue'
import InspectionView from './InspectionView.vue'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = dockerOf(props.session)
usePoll(
  () => props.active,
  6000,
  () => pollDocker(props.session),
)
onBeforeUnmount(() => closeDockerView(props.session))

function back(): void {
  closeDockerView(props.session)
  void pollDocker(props.session, { force: true })
}
</script>

<template>
  <PanelLayout :flush="state.view?.type === 'logs'">
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="pollDocker(session, { force: true })">
        <AppIcon name="refresh" />
      </button>
    </template>
    <div class="docker-view">
      <template v-if="state.view">
        <div class="dback">
          <button class="ib" :title="t('docker.back')" @click="back"><AppIcon name="arrow-left" /></button>
          <b>{{ state.view.title }}</b>
          <ContainerActions v-if="state.view.type === 'logs'" :session="session" :container="state.view.container" />
        </div>
        <template v-if="state.view.type === 'logs'">
          <div class="dk-state">
            <span
              class="dot"
              :class="'lv-' + stateLevel(state.view.container.state)"
              :title="state.view.container.state"
            ></span>
            <span class="dim">
              {{ state.view.container.image }} ·
              {{ state.busy.has(state.view.container.name) ? '…' : state.view.container.status }}
            </span>
          </div>
          <LogViewer :view="state.view.log" />
        </template>
        <InspectionView v-else :data="state.view.data" :error="state.view.error" />
      </template>
      <DockerList v-else :session="session" />
    </div>
  </PanelLayout>
</template>

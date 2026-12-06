<script setup lang="ts">
// The Kubernetes panel: the list, or a view opened from it (logs, description or YAML) with a way back.
import { onBeforeUnmount } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { LogViewer } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import KubeActions from './KubeActions.vue'
import KubeList from './KubeList.vue'
import { closeKubeView, kubeOf, pollKube, showKubeLogs, showKubeText } from './kube-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = kubeOf(props.session)
usePoll(
  () => props.active,
  10000,
  () => pollKube(props.session),
)
onBeforeUnmount(() => closeKubeView(props.session))

function back(): void {
  closeKubeView(props.session)
  void pollKube(props.session, { force: true })
}

const FORMATS = [
  ['describe', 'info'],
  ['yaml', 'code'],
] as const

function chooseContainer(event: Event): void {
  const view = state.view
  if (view?.type === 'logs') showKubeLogs(props.session, view.item, (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <PanelLayout :flush="state.view?.type === 'logs'">
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="pollKube(session, { force: true })">
        <AppIcon name="refresh" />
      </button>
    </template>
    <div class="docker-view">
      <template v-if="state.view">
        <div class="dback">
          <button class="ib" :title="t('docker.back')" @click="back"><AppIcon name="arrow-left" /></button>
          <b>{{ state.view.title }}</b>
          <KubeActions v-if="state.view.type === 'logs'" :session="session" :item="state.view.item" in-view />
        </div>
        <template v-if="state.view.type === 'logs'">
          <div class="dk-state">
            <span class="dot" :class="'lv-' + state.view.item.level"></span>
            <span class="dim">
              {{ state.view.item.namespace }} ·
              {{ 'status' in state.view.item ? state.view.item.status : state.view.item.kind }}
              <template v-if="'ready' in state.view.item"> · {{ state.view.item.ready }}</template>
            </span>
            <select
              v-if="state.view.item.type === 'pod' && state.view.item.containers.length > 1"
              class="lsel"
              :aria-label="t('kube.container')"
              :value="state.view.container"
              @change="chooseContainer"
            >
              <option v-for="name in state.view.item.containers" :key="name" :value="name">{{ name }}</option>
            </select>
          </div>
          <LogViewer :view="state.view.log" />
        </template>
        <template v-else>
          <div class="seg">
            <button
              v-for="[format, icon] in FORMATS"
              :key="format"
              :class="{ on: state.view.format === format }"
              @click="state.view.format !== format && showKubeText(session, state.view.target, format)"
            >
              <AppIcon :name="icon" /><span>{{ t('kube.' + format) }}</span>
            </button>
          </div>
          <div v-if="state.view.error" class="msg small err">{{ state.view.error }}</div>
          <div v-else-if="state.view.text == null" class="msg small">{{ t('dash.checking') }}</div>
          <pre v-else class="kube-text">{{ state.view.text }}</pre>
        </template>
      </template>
      <KubeList v-else :session="session" />
    </div>
  </PanelLayout>
</template>

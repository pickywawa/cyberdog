<script setup lang="ts">
// The logs panel: the source (journal, a unit, a known file or any file), start and stop, the favorites, the stream.
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import LogViewer from './LogViewer.vue'
import {
  applyFavorite,
  deleteFavorite,
  favorites,
  loadFavorites,
  LOG_SOURCES,
  logsOf,
  saveFavorite,
  setSource,
  startLogs,
  stopLogs,
} from './logs-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = logsOf(props.session)
const needs = computed(() => LOG_SOURCES[state.source]?.needs)
const live = computed(() => state.view.state === 'live')

onMounted(() => {
  void loadFavorites()
  if (!live.value && !state.userStopped) startLogs(props.session)
})
onBeforeUnmount(() => stopLogs(props.session, false))

function chooseSource(event: Event): void {
  setSource(props.session, { source: (event.target as HTMLSelectElement).value })
  startLogs(props.session)
}

function typeTarget(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  setSource(props.session, needs.value === 'unit' ? { unit: value } : { path: value })
}

const toggleRun = (): void => (live.value ? stopLogs(props.session, true) : startLogs(props.session))
const favoriteTitle = (text: string, level: string): string =>
  [text, level !== 'all' ? t('log.level.' + level) : ''].filter(Boolean).join(' · ')
</script>

<template>
  <PanelLayout flush>
    <div class="lsrc">
      <select class="lsel src" :value="state.source" @change="chooseSource">
        <option v-for="(_, key) in LOG_SOURCES" :key="key" :value="key">{{ t('log.src.' + key) }}</option>
      </select>
      <input
        v-if="needs"
        class="lf"
        spellcheck="false"
        :value="needs === 'unit' ? state.unit : state.path"
        :placeholder="t(needs === 'unit' ? 'log.unit_ph' : 'log.path_ph')"
        @input="typeTarget"
        @keydown.enter="startLogs(session)"
      />
      <button class="ib" :title="t(live ? 'log.stop' : 'log.start')" @click="toggleRun">
        <AppIcon :name="live ? 'stop' : 'play'" />
      </button>
    </div>
    <div class="favs">
      <small class="dim">{{ t('log.favs') }}</small>
      <span v-for="favorite in favorites" :key="favorite.id" class="fav">
        <button
          class="chip"
          :title="favoriteTitle(favorite.text, favorite.level)"
          @click="applyFavorite(session, favorite)"
        >
          {{ favorite.name }}
        </button>
        <button class="fx" @click="deleteFavorite(favorite)"><AppIcon name="x" /></button>
      </span>
      <small v-if="!favorites.length" class="dim">{{ t('log.no_favs') }}</small>
    </div>
    <LogViewer :view="state.view">
      <template #tools>
        <button class="ib" :title="t('log.fav_save')" @click="saveFavorite(session)"><AppIcon name="star" /></button>
      </template>
    </LogViewer>
  </PanelLayout>
</template>

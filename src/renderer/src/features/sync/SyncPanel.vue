<script setup lang="ts">
// The synchronized folders of the server: their state, compare, watch on or off, edit, delete; a click opens the
// server's folder in the explorer.
import type { SyncPairView } from '@shared/transfers/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { loadPane } from '../explorer/pane'
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import { folderName, isLive, shortPath, stateText } from './sync-pairs'
import { compareSync, editPair, isWatching, pairsOf, removePair, toggleWatch } from './sync-store'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const pairs = computed(() => pairsOf(props.session.server.id))

const add = () => editPair(props.session.server, props.session.active.path || '/')
const compare = (pair: SyncPairView) => compareSync(pair.id, { title: folderName(pair.local), serverId: pair.serverId })
const show = (pair: SyncPairView) => loadPane(props.session.active, pair.remote)
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('sync.add')" @click="add"><AppIcon name="plus" /></button>
    </template>
    <div class="dim small sync-intro">{{ t('sync.intro') }}</div>
    <div v-if="!pairs.length" class="msg small">{{ t('sync.none') }}</div>
    <div
      v-for="pair in pairs"
      :key="pair.id"
      class="ps-row sync-pair"
      :class="{ on: isLive(pair), err: pair.state === 'error' }"
      :title="pair.remote"
      @click="show(pair)"
    >
      <span class="ps-ic sync-pic"><AppIcon name="sync" /></span>
      <div class="svc-main">
        <b>{{ folderName(pair.local) }}</b>
        <small class="dim mono" :title="pair.local">{{ shortPath(pair.local, 40) }}</small>
        <small class="dim mono" :title="pair.remote">→ {{ shortPath(pair.remote, 38) }}</small>
        <small class="sync-state">{{ stateText(pair, t) }}</small>
      </div>
      <span class="svc-btns">
        <button class="ib" :title="t('sync.compare')" @click.stop="compare(pair)"><AppIcon name="search" /></button>
        <button
          class="ib"
          :title="t(isWatching(pair) ? 'sync.watch_off' : 'sync.watch_on')"
          @click.stop="toggleWatch(pair)"
        >
          <AppIcon :name="isWatching(pair) ? 'pause' : 'play'" />
        </button>
        <button class="ib" :title="t('qa.edit')" @click.stop="editPair(session.server, pair.remote, pair)">
          <AppIcon name="pencil" />
        </button>
        <button class="ib" :title="t('qa.delete')" @click.stop="removePair(pair)"><AppIcon name="trash" /></button>
      </span>
    </div>
  </PanelLayout>
</template>

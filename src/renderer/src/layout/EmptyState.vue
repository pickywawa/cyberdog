<script setup lang="ts">
// The welcome screen while no tab is open: add a server, import from the clients found on this computer, import or
// export a configuration ("Export" only shows while there are fewer than 4 other cards).
import { computed } from 'vue'
import iconUrl from '../assets/icon.svg'
import { t } from '../i18n'
import AppIcon from '../ui/AppIcon.vue'
import { importCardText, useClientImport, type ImportSourceView } from '../features/client-import/client-import'
import { exportConfiguration, importConfiguration } from '../features/config-transfer/config-transfer'
import { serverHooks } from '../features/servers/server-hooks'

const clientImport = useClientImport()
const sources = computed(() => clientImport.sources.filter(source => source.auto))
const exportShown = computed(() => sources.value.length + 2 < 4)

const cardClass = (source: ImportSourceView, index: number) => [
  `c${2 + (index % 3)}`,
  {
    done: source.total && !source.fresh && !source.locked,
    'has-new': source.fresh || source.locked,
  },
]
</script>

<template>
  <div id="empty" data-testid="empty-state">
    <div class="hero">
      <img class="logo" :src="iconUrl" alt="" />
      <h1>{{ t('empty.title') }}</h1>
      <p class="none">{{ t('empty.none') }}</p>
      <p class="sub">{{ t('empty.sub') }}</p>
      <div class="cards">
        <button id="card-add" class="card-btn c1" @click="serverHooks.edit(null)">
          <span class="ct"><AppIcon name="plus" /></span>
          <b>{{ t('card.add.t') }}</b><small>{{ t('card.add.d') }}</small>
        </button>
        <button
          v-for="(source, index) in sources"
          :key="source.id"
          type="button"
          class="card-btn card-import"
          :class="cardClass(source, index)"
          @click="clientImport.preview(source.id)"
        >
          <span class="ct"><AppIcon name="download" /></span>
          <b>{{ t('imp.card_t', { app: source.label }) }}</b><small>{{ importCardText(source) }}</small>
        </button>
        <button id="card-zip" class="card-btn c3" @click="importConfiguration()">
          <span class="ct"><AppIcon name="archive" /></span>
          <b>{{ t('card.zip.t') }}</b><small>{{ t('card.zip.d') }}</small>
        </button>
        <button v-if="exportShown" id="card-export" class="card-btn c4" @click="exportConfiguration()">
          <span class="ct"><AppIcon name="upload" /></span>
          <b>{{ t('card.export.t') }}</b><small>{{ t('card.export.d') }}</small>
        </button>
      </div>
      <p class="tip">{{ t('empty.tip') }}</p>
    </div>
  </div>
</template>

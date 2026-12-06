<script setup lang="ts">
// The list of the panel: context, namespace, search and kind, a summary of the levels, then the resources.
// A pod opens its logs, an event the object it is about, anything else its description.
import type { KubeItem } from '@shared/ops/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import KubeActions from './KubeActions.vue'
import { eventTarget, KINDS, levelCounts, matchesQuery, rowText } from './kube-items'
import { kubeOf, setContext, setKind, setKubeQuery, setNamespace, showKubeLogs, showKubeText } from './kube-state'

const props = defineProps<{ session: ServerSession }>()

const state = kubeOf(props.session)
const items = computed(() => state.items.filter(item => matchesQuery(item, state.query)))
const counts = computed(() => levelCounts(state.items).filter(([, count]) => count))
const rows = computed(() => {
  const ctx = { now: Date.now(), t }
  return items.value.map(item => ({ item, text: rowText(item, !state.namespace, ctx) }))
})

const valueOf = (event: Event): string => (event.target as HTMLInputElement | HTMLSelectElement).value

function open(item: KubeItem): void {
  if (item.type === 'pod') return showKubeLogs(props.session, item)
  const target = item.type === 'event' ? eventTarget(item) : item
  if (target) void showKubeText(props.session, target)
}
</script>

<template>
  <div class="kube-tools">
    <select
      v-if="state.info?.contexts.length"
      class="lsel"
      :aria-label="t('kube.context')"
      :title="t('kube.context')"
      :value="state.context"
      @change="setContext(session, valueOf($event))"
    >
      <option v-for="context in state.info.contexts" :key="context" :value="context">{{ context }}</option>
    </select>
    <select
      class="lsel"
      :aria-label="t('kube.namespace')"
      :title="t('kube.namespace')"
      :value="state.namespace"
      :disabled="state.kind === 'nodes'"
      @change="setNamespace(session, valueOf($event))"
    >
      <option value="">{{ t('kube.all_namespaces') }}</option>
      <option v-for="namespace in state.namespaces" :key="namespace" :value="namespace">{{ namespace }}</option>
    </select>
  </div>
  <input
    class="s-filter"
    spellcheck="false"
    :placeholder="t('kube.search')"
    :value="state.query"
    @input="setKubeQuery(session, valueOf($event))"
  />
  <div class="chips kube-kinds">
    <button
      v-for="[kind, icon] in KINDS"
      :key="kind"
      class="chip"
      :class="{ on: state.kind === kind }"
      @click="setKind(session, kind)"
    >
      <AppIcon :name="icon" /><span>{{ t('kube.kind.' + kind) }}</span>
    </button>
  </div>
  <div class="kube-summary">
    <span v-for="[level, n] in counts" :key="level" class="mchip" :class="'lv-' + level">
      {{ t('kube.count.' + level, { n }) }}
    </span>
    <span v-if="state.items.length && state.kind === 'pods' && !state.metrics" class="dim">
      {{ t('kube.no_metrics') }}
    </span>
  </div>
  <div class="kube-list">
    <div v-if="state.error" class="msg small err">{{ state.error }}</div>
    <div v-else-if="!state.loaded" class="msg small">{{ t('dash.checking') }}</div>
    <div v-else-if="!items.length" class="msg small">{{ t(state.items.length ? 'kube.no_match' : 'kube.none') }}</div>
    <template v-else>
      <div
        v-for="{ item, text } in rows"
        :key="item.type + '/' + item.namespace + '/' + item.name"
        class="dk click"
        :class="{ 'kube-event': item.type === 'event' }"
        :title="item.type === 'event' ? item.message : t(item.type === 'pod' ? 'kube.logs' : 'kube.describe')"
        @click="open(item)"
      >
        <span class="dot" :class="'lv-' + item.level"></span>
        <div class="svc-main">
          <b>{{ text.title }}</b>
          <small v-if="item.type === 'event'" class="kube-msg">{{ item.message }}</small>
          <small class="dim">{{ text.sub }}</small>
          <span v-if="text.chips.length" class="dk-res">
            <span v-for="(chip, i) in text.chips" :key="i" class="mchip" :class="'lv-' + chip.level">
              {{ chip.text }}
            </span>
          </span>
        </div>
        <KubeActions v-if="item.type !== 'event'" :session="session" :item="item" />
      </div>
    </template>
  </div>
</template>

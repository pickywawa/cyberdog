<script setup lang="ts">
// The preview of a synchronization: "comparing…" (cancel closes it) until the comparison comes, then the differences
// by kind (added, modified, deleted, conflicts), each one or each group can be unticked. Answers the paths to apply.
import type { SyncChange, SyncComparison, SyncKind } from '@shared/transfers/types'
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { toastError } from '../../ui/toast'
import { changeDetail, runLabel, shortPath, SHOWN_ROWS, SYNC_KINDS } from './sync-pairs'

export interface SyncChoice {
  token: string
  rels: string[]
}

const props = defineProps<{ comparing: Promise<SyncComparison>; watch: boolean; where: (remote: string) => string }>()
const emit = defineEmits<{ close: [choice: SyncChoice | null] }>()

const result = shallowRef<SyncComparison | null>(null)
const chosen = reactive(new Set<string>())
const runButton = ref<HTMLButtonElement>()

onMounted(async () => {
  try {
    const comparison = await props.comparing
    comparison.items.filter(item => item.checked).forEach(item => chosen.add(item.rel))
    result.value = comparison
    setTimeout(() => runButton.value?.focus())
  } catch (error) {
    toastError(error)
    emit('close', null)
  }
})

const groups = computed(() =>
  SYNC_KINDS.map(kind => ({ kind, items: result.value?.items.filter(item => item.kind === kind) ?? [] })).filter(
    group => group.items.length,
  ),
)
const remote = computed(() => (result.value ? props.where(result.value.remote) : ''))
/** nothing differs: OK only closes, unless watching starts */
const nothing = computed(() => !result.value?.items.length && !props.watch)

const chosenIn = (items: SyncChange[]): number => items.filter(item => chosen.has(item.rel)).length

function setGroup(items: SyncChange[], on: boolean): void {
  items.forEach(item => (on ? chosen.add(item.rel) : chosen.delete(item.rel)))
}

function setOne(item: SyncChange, on: boolean): void {
  if (on) chosen.add(item.rel)
  else chosen.delete(item.rel)
}

const checked = (event: Event): boolean => (event.target as HTMLInputElement).checked

function submit(): void {
  if (!result.value || nothing.value) return emit('close', null)
  emit('close', { token: result.value.token, rels: [...chosen] })
}

const groupClass = (kind: SyncKind) => 'sync-group k-' + kind
</script>

<template>
  <div v-if="!result" class="card sync-busy" role="status">
    <span class="server-spinner"></span><span>{{ t('sync.comparing') }}</span>
    <div class="btns">
      <button type="button" @click="emit('close', null)">{{ t('btn.cancel') }}</button>
    </div>
  </div>
  <form v-else class="card wide sync-preview" @submit.prevent="submit">
    <h3>{{ t('sync.preview_title') }}</h3>
    <div class="sync-route">
      <span class="mono" :title="result.local">{{ shortPath(result.local, 44) }}</span>
      <AppIcon name="chevron-right" />
      <span class="mono" :title="remote">{{ shortPath(remote, 44) }}</span>
    </div>
    <template v-if="result.items.length">
      <div class="dim small">
        {{ t('sync.summary', { n: result.items.length }) }}
        <template v-if="result.same"> · {{ t('sync.same', { n: result.same }) }}</template>
      </div>
      <div class="sync-groups">
        <div v-for="group in groups" :key="group.kind" :class="groupClass(group.kind)">
          <label class="check sync-ghead">
            <input
              type="checkbox"
              :checked="chosenIn(group.items) === group.items.length"
              :indeterminate="chosenIn(group.items) > 0 && chosenIn(group.items) < group.items.length"
              @change="setGroup(group.items, checked($event))"
            />
            <span class="sync-dot"></span>
            <b>{{ t('sync.k.' + group.kind) }}</b>
            <span class="dim">{{ chosenIn(group.items) }} / {{ group.items.length }}</span>
          </label>
          <div class="sync-rows">
            <label v-for="item in group.items.slice(0, SHOWN_ROWS)" :key="item.rel" class="sync-row" :title="item.rel">
              <input type="checkbox" :checked="chosen.has(item.rel)" @change="setOne(item, checked($event))" />
              <span class="sync-ic"><AppIcon :name="item.dir ? 'folder' : 'file'" /></span>
              <span class="sync-rel">{{ item.rel + (item.dir ? '/' : '') }}</span>
              <small class="dim">{{ changeDetail(item, t) }}</small>
            </label>
            <div v-if="group.items.length > SHOWN_ROWS" class="dim small sync-more">
              {{ t('sync.more', { n: group.items.length - SHOWN_ROWS }) }}
            </div>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="msg small sync-same">{{ t('sync.identical') }}</div>
    <div v-if="result.remoteMissing" class="dim small">{{ t('sync.remote_missing') }}</div>
    <div class="btns">
      <button type="button" @click="emit('close', null)">{{ t('btn.cancel') }}</button>
      <button ref="runButton" class="primary" :disabled="!nothing && !chosen.size && !watch">
        {{ nothing ? 'OK' : runLabel(chosen.size, watch, t) }}
      </button>
    </div>
  </form>
</template>

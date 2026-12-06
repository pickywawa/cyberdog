<script setup lang="ts">
// The choice of what goes into an exported configuration: groups, servers, quick actions, saved folders.
// The actions made for a server follow its checkbox.
import type { ConfigCatalog } from '@shared/ipc/contract'
import { computed, onMounted, reactive, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { toast, toastError } from '../../ui/toast'
import ExportSection from './ExportSection.vue'
import { EXPORT_KINDS, exportItems, type ExportKind } from './export-items'

const props = defineProps<{ catalog: ConfigCatalog }>()
const emit = defineEmits<{ close: [] }>()

const selected = reactive(
  Object.fromEntries(EXPORT_KINDS.map(kind => [kind, new Set(props.catalog[kind].map(item => item.id))])) as Record<
    ExportKind,
    Set<string>
  >,
)
const busy = ref(false)
const form = ref<HTMLFormElement>()

const kinds = EXPORT_KINDS.filter(kind => kind !== 'groups' || props.catalog.groups.length)
const total = computed(() => EXPORT_KINDS.reduce((n, kind) => n + selected[kind].size, 0))

function followServer(serverId: string, on: boolean): void {
  for (const action of props.catalog.actions.filter(a => a.serverId === serverId))
    if (on) selected.actions.add(action.id)
    else selected.actions.delete(action.id)
}

function toggle(kind: ExportKind, ids: string[], on: boolean): void {
  for (const id of ids) {
    if (on) selected[kind].add(id)
    else selected[kind].delete(id)
    if (kind === 'servers') followServer(id, on)
  }
}

async function submit(): Promise<void> {
  busy.value = true
  try {
    const selection = Object.fromEntries(EXPORT_KINDS.map(kind => [kind, [...selected[kind]]]))
    const result = await api.invoke('config:export', selection)
    if (!result) return
    emit('close')
    toast(t('config.exported', { n: result.count, path: result.path }), false, 6000)
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

onMounted(() => form.value?.querySelector<HTMLElement>('input, button')?.focus())
</script>

<template>
  <form
    ref="form"
    class="card config-card"
    role="dialog"
    aria-modal="true"
    :aria-label="t('config.title')"
    @submit.prevent="submit"
  >
    <h3>{{ t('config.title') }}</h3>
    <p class="note">{{ t('config.note') }}</p>
    <div class="config-sections">
      <ExportSection
        v-for="kind in kinds"
        :key="kind"
        :kind="kind"
        :items="exportItems(kind, catalog)"
        :selected="selected[kind]"
        @toggle="(ids, on) => toggle(kind, ids, on)"
      />
    </div>
    <small class="dim" role="status">{{ t('config.selected', { n: total }) }}</small>
    <div class="btns">
      <button type="button" @click="emit('close')">{{ t('btn.cancel') }}</button>
      <button type="submit" class="primary" :disabled="busy || !total">{{ t('config.export') }}</button>
    </div>
  </form>
</template>

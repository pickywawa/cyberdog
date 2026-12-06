<script setup lang="ts">
// What an import would add or update; the master password of the source when it is needed.
import { computed, onMounted, reactive, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { toast, toastError } from '../../ui/toast'
import { useServers } from '../servers/servers-store'
import type { ImportPreview, ImportResult } from './client-import'
import ImportSection from './ImportSection.vue'
import { passwordNotes } from './import-notes'

const props = defineProps<{ preview: ImportPreview }>()
const emit = defineEmits<{ close: [answer?: { unlock: string }] }>()

const items = props.preview.items
const selected = reactive(new Set(items.filter(item => item.status === 'new').map(item => item.i)))
const fresh = items.filter(item => item.status === 'new')
const existing = items.filter(item => item.status === 'existing')
const notes = passwordNotes(props.preview)
const busy = ref(false)
const master = ref('')
const form = ref<HTMLFormElement>()

const needsMaster = computed(
  () => !!props.preview.locked || (!!props.preview.master && items.some(i => i.pw === 'master' || i.pw === 'wrong')),
)
const wrongMaster = props.preview.locked === 'master_wrong' || items.some(item => item.pw === 'wrong')

function toggle(ids: number[], on: boolean): void {
  for (const id of ids)
    if (on) selected.add(id)
    else selected.delete(id)
}

function unlock(): void {
  if (master.value) emit('close', { unlock: master.value })
}

function report(result: ImportResult): void {
  const done =
    t('imp.done', { added: result.added, updated: result.updated, passwords: result.passwords }) +
    (result.bastions ? ' ' + t('imp.bastions_added', { n: result.bastions }) : '')
  if (!result.failed.length) return toast(done, false, 6000)
  const names = result.failed.map(f => `${f.name} (${errorText(new Error(f.error))})`).join(', ')
  toast(`${done} ${t('imp.failed', { n: result.failed.length, names })}`, true, 10000)
}

async function submit(): Promise<void> {
  busy.value = true
  try {
    const result = (await api.invoke('import:apply', props.preview.token, [...selected])) as unknown as ImportResult
    const servers = useServers()
    servers.servers = result.servers
    servers.groups = result.groups
    emit('close')
    report(result)
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

onMounted(() => form.value?.querySelector<HTMLElement>('.imp-master input, button.primary')?.focus())
</script>

<template>
  <form
    ref="form"
    class="card config-card imp-card"
    role="dialog"
    aria-modal="true"
    :aria-label="t('imp.title', { app: preview.label })"
    @submit.prevent="submit"
  >
    <h3>{{ t('imp.title', { app: preview.label }) }}</h3>
    <p class="note imp-file">{{ t('imp.source', { file: preview.file }) }}</p>
    <div v-if="needsMaster" class="imp-master">
      <p class="note">{{ t(preview.locked ? 'imp.locked_config' : 'imp.master_hint', { app: preview.label }) }}</p>
      <p v-if="wrongMaster" class="imp-err">{{ t('imp.master_wrong') }}</p>
      <div class="imp-master-row">
        <input
          v-model="master"
          type="password"
          autocomplete="off"
          :placeholder="t('imp.master_label')"
          :aria-label="t('imp.master_label')"
          @keydown.enter.prevent="unlock"
        />
        <button type="button" @click="unlock">{{ t('imp.unlock') }}</button>
      </div>
    </div>
    <p v-for="[kind, text] in notes" :key="text" class="imp-note" :class="kind">{{ text }}</p>
    <div class="config-sections">
      <ImportSection :title="t('imp.new')" :items="fresh" :selected="selected" :open="true" @toggle="toggle" />
      <ImportSection
        :title="t('imp.existing')"
        :items="existing"
        :selected="selected"
        :open="!fresh.length"
        @toggle="toggle"
      />
      <p v-if="!items.length && !preview.locked" class="dim">{{ t('imp.none_found') }}</p>
    </div>
    <div class="btns">
      <button type="button" @click="emit('close')">{{ t('btn.cancel') }}</button>
      <button type="submit" class="primary" :disabled="busy || !selected.size">
        {{ t('imp.import', { n: selected.size }) }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
// The information of a file or a selection; the size and the content of folders are counted by the server.
import type { FileEntry } from '@shared/files/types'
import { computed, onMounted, reactive, ref } from 'vue'
import { language, t } from '../../i18n'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import { errorText } from '../../ui/errors'
import { fileIcon } from '../../ui/icons'
import { hasPermissions } from '../servers/server-labels'
import { connectionId } from './connection'
import { dateOf, extOf, octalOf, permsOf, sizeOf, typeOf } from './file-format'
import { fullPath, type Pane } from './pane'

const props = defineProps<{ pane: Pane; entries: FileEntry[] }>()
const emit = defineEmits<{ close: [answer: 'permissions' | null] }>()

const one = computed(() => (props.entries.length === 1 ? (props.entries[0] ?? null) : null))
const paths = props.entries.map(entry => fullPath(props.pane, entry))
const ownership = hasPermissions(props.pane.server)
const icon = computed(() => (one.value ? fileIcon(one.value, extOf(one.value)) : { name: 'copy', kind: 'file' }))
const computing = t('info.computing')
const counted = reactive({ size: computing, content: computing, link: '' })
const ok = ref<HTMLButtonElement>()

const typeText = (entry: FileEntry) => typeOf(entry) + (extOf(entry) ? ` (.${extOf(entry)})` : '')
const number = (value: number) => value.toLocaleString(language())

async function count(): Promise<void> {
  try {
    const info = await api.invoke('files:info', await connectionId(props.pane.connection), paths)
    const partial = info.partial ? '≥ ' : ''
    const bytes = info.size >= 1024 ? ` (${number(info.size)} ${t('info.bytes')})` : ''
    counted.size = partial + sizeOf(info.size) + bytes
    counted.content = partial + t('info.counts', { files: number(info.files), dirs: number(info.dirs) })
    counted.link = (paths[0] && info.links[paths[0]]) || '—'
  } catch (error) {
    Object.assign(counted, { size: errorText(error), content: '—' })
  }
}

onMounted(() => {
  ok.value?.focus()
  void count()
})
</script>

<template>
  <section class="card info-card" role="dialog" aria-modal="true" :aria-label="t('ctx.info')" tabindex="-1">
    <h3>
      <span class="fi" :class="'ic-' + icon.kind"><AppIcon :name="icon.name" /></span>
      <span>{{ one ? one.name : t('ex.selected', { n: entries.length }) }}</span>
    </h3>
    <div class="info-list">
      <div class="info-row">
        <span class="dim">{{ t('info.where') }}</span><span class="mono">{{ one ? paths[0] : pane.path }}</span>
      </div>
      <div v-if="one" class="info-row">
        <span class="dim">{{ t('col.type') }}</span><span>{{ typeText(one) }}</span>
      </div>
      <div v-else class="info-row">
        <span class="dim">{{ t('info.items') }}</span><span>{{ t('ex.items', { n: entries.length }) }}</span>
      </div>
      <div class="info-row">
        <span class="dim">{{ t('col.size') }}</span><span>{{ counted.size }}</span>
      </div>
      <div v-if="entries.some(entry => entry.isDir)" class="info-row">
        <span class="dim">{{ t('info.content') }}</span><span>{{ counted.content }}</span>
      </div>
      <div v-if="one?.isLink" class="info-row">
        <span class="dim">{{ t('info.link') }}</span><span class="mono">{{ counted.link }}</span>
      </div>
      <div v-if="one?.mtime" class="info-row">
        <span class="dim">{{ t('col.modified') }}</span>
        <span>{{ dateOf(one.mtime, { dateStyle: 'full', timeStyle: 'medium' }) }}</span>
      </div>
      <template v-if="one && ownership">
        <div class="info-row">
          <span class="dim">{{ t('col.owner') }}</span><span>{{ one.owner }} · {{ one.group }}</span>
        </div>
        <div class="info-row">
          <span class="dim">{{ t('col.perms') }}</span><span>{{ permsOf(one) }} ({{ octalOf(one.mode) }})</span>
        </div>
      </template>
    </div>
    <div class="btns">
      <button v-if="one && ownership" type="button" @click="emit('close', 'permissions')">
        {{ t('ctx.permissions') }}
      </button>
      <button ref="ok" type="button" class="primary" @click="emit('close', null)">OK</button>
    </div>
  </section>
</template>

<script setup lang="ts">
// The open files, one tab each (● when changed). Tabs that do not fit are hidden, never the current one, and a list
// at the end of the bar gives every open file.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { fileIcon } from '../../ui/icons'
import { openMenuAt } from '../../ui/menu/menu'
import { extOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { closeFile } from './editor-save'
import { activeDoc, editorOf, isDirty, showFile, type EditorDoc } from './editor-store'
import { fittingTabs, tabLabel } from './editor-tabs'

const props = defineProps<{ session: ServerSession }>()

const state = editorOf(props.session)
const bar = ref<HTMLElement>()
const list = ref<HTMLElement>()
const hidden = ref(new Set<string>())
const overflowing = ref(false)

const active = computed(() => activeDoc(state))
/** the file of the other view, when split */
const other = computed(() => (state.views.length > 1 ? state.views[1 - state.current]?.file : null))

const iconOf = (doc: EditorDoc) => fileIcon({ isDir: false, isLink: false }, extOf({ name: doc.name, isDir: false }))

async function fit(): Promise<void> {
  hidden.value = new Set()
  overflowing.value = false
  await nextTick()
  const box = list.value
  if (!box || box.scrollWidth <= box.clientWidth) return
  overflowing.value = true
  await nextTick()
  const tabs = [...box.children] as HTMLElement[]
  const current = Math.max(
    0,
    state.files.findIndex(doc => doc === active.value),
  )
  const keep = fittingTabs(
    tabs.map(tab => tab.offsetWidth),
    box.clientWidth,
    current,
  )
  hidden.value = new Set(state.files.filter((_, index) => !keep.has(index)).map(doc => doc.id))
}

function filesMenu(event: MouseEvent): void {
  const items = state.files.map(doc => ({
    label: doc.name + (isDirty(doc) ? ' ●' : ''),
    icon: iconOf(doc).name,
    checked: doc === active.value,
    run: () => showFile(props.session, doc),
  }))
  openMenuAt(event.currentTarget as Element, items)
}

const observer = new ResizeObserver(() => void fit())
onMounted(() => bar.value && observer.observe(bar.value))
onBeforeUnmount(() => observer.disconnect())
watch(
  () => [state.files.map(doc => doc.id).join(), active.value?.id],
  () => void fit(),
)

const middleClick = (event: MouseEvent, doc: EditorDoc) => event.button === 1 && void closeFile(props.session, doc)
</script>

<template>
  <div ref="bar" class="ed-tabbar">
    <div ref="list" class="ed-tabs" role="tablist">
      <div
        v-for="doc in state.files"
        :key="doc.id"
        class="ed-tab"
        :class="{ active: doc === active, other: doc === other, dirty: isDirty(doc) }"
        role="tab"
        :aria-selected="doc === active"
        :title="doc.path"
        :hidden="hidden.has(doc.id)"
        :data-id="doc.id"
        @click="showFile(session, doc)"
        @auxclick="middleClick($event, doc)"
      >
        <span :class="'fi ic-' + iconOf(doc).kind"><AppIcon :name="iconOf(doc).name" /></span>
        <span class="ed-name">{{ tabLabel(doc, state.files) }}</span>
        <span class="ed-dot">●</span>
        <button
          type="button"
          class="ed-close"
          :title="t('editor.close')"
          :aria-label="t('editor.close')"
          @click.stop="closeFile(session, doc)"
        >
          <AppIcon name="x" />
        </button>
      </div>
    </div>
    <button
      v-if="overflowing"
      type="button"
      class="ed-more"
      :title="t('editor.files')"
      :aria-label="t('editor.files')"
      @click="filesMenu"
    >
      <span>{{ hidden.size }}</span>
      <AppIcon name="chevron-down" />
    </button>
  </div>
</template>

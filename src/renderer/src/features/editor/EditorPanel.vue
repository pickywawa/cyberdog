<script setup lang="ts">
// The editor panel of a server tab: the tabs of the open files, the bar of a known configuration file, one view or
// two side by side, and the status bar. Its head toggles the minimap, line wrapping and the split, and saves.
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import PanelLayout from '../server-views/PanelLayout.vue'
import { useSettings } from '../settings/settings-store'
import type { ServerSession } from '../server-tab/server-session'
import ConfigBar from './ConfigBar.vue'
import { saveFile } from './editor-save'
import { activeDoc, editorOf, isDirty, toggleSplit } from './editor-store'
import EditorStatus from './EditorStatus.vue'
import EditorTabs from './EditorTabs.vue'
import EditorView from './EditorView.vue'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = editorOf(props.session)
const settings = useSettings()
const doc = computed(() => activeDoc(state))

const toggleMinimap = () => void settings.update({ editorMinimap: settings.settings.editorMinimap === false })
const toggleWrap = () => void settings.update({ editorWrap: !settings.settings.editorWrap })
const save = () => doc.value && void saveFile(doc.value)
</script>

<template>
  <PanelLayout flush>
    <template #actions>
      <button
        class="ib"
        :class="{ on: settings.settings.editorMinimap !== false }"
        :title="t('editor.minimap')"
        :aria-label="t('editor.minimap')"
        @click="toggleMinimap"
      >
        <AppIcon name="minimap" />
      </button>
      <button
        class="ib"
        :class="{ on: settings.settings.editorWrap }"
        :title="t('editor.wrap')"
        :aria-label="t('editor.wrap')"
        @click="toggleWrap"
      >
        <AppIcon name="wrap" />
      </button>
      <button
        class="ib"
        :class="{ on: state.views.length > 1 }"
        :title="t('editor.split')"
        :aria-label="t('editor.split')"
        @click="toggleSplit(session)"
      >
        <AppIcon name="split" />
      </button>
      <button
        class="ib"
        :title="t('editor.save')"
        :aria-label="t('editor.save')"
        :disabled="!doc || !isDirty(doc)"
        data-testid="editor-save"
        @click="save"
      >
        <AppIcon name="save" />
      </button>
    </template>
    <div class="editor-panel">
      <EditorTabs :session="session" />
      <ConfigBar v-if="doc?.config" :key="doc.id" :state="state" :doc="doc" :config="doc.config" />
      <div class="ed-split">
        <EditorView v-for="(_, index) in state.views" :key="index" :session="session" :index="index" />
      </div>
      <EditorStatus v-if="doc" :state="state" :doc="doc" />
    </div>
  </PanelLayout>
</template>

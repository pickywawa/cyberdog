<script setup lang="ts">
// One view of the editor showing a comparison: Monaco's diff editor, the left text against the right one. The right
// one is editable when it is an open file (its unsaved changes): ⌘S saves that file.
import { computed, markRaw, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type * as Monaco from 'monaco-editor'
import { t } from '../../i18n'
import { useSettings } from '../settings/settings-store'
import type { ServerSession } from '../server-tab/server-session'
import { closeFile, saveFile } from './editor-save'
import { attachEditor, editorOf, focusView, type EditorDoc, type EditorPart } from './editor-store'
import { editorOptions, loadMonaco } from './monaco'

const props = defineProps<{ session: ServerSession; index: number }>()

const state = editorOf(props.session)
const part = computed(() => state.views[props.index] as EditorPart)
const settings = useSettings()
const host = ref<HTMLElement>()
let diff: Monaco.editor.IStandaloneDiffEditor | null = null
let attached: EditorPart | null = null

function show(doc: EditorDoc | null): void {
  if (!diff || !doc?.diff) return
  diff.setModel({ original: doc.diff.original, modified: doc.model })
  diff.updateOptions({ readOnly: !doc.diff.live })
}

onMounted(async () => {
  const monaco = await loadMonaco()
  if (!host.value) return
  const created = monaco.editor.createDiffEditor(host.value, {
    ...editorOptions(settings.settings),
    theme: 'cyberdog',
    automaticLayout: true,
    fixedOverflowWidgets: true,
    scrollBeyondLastLine: false,
    fontFamily: 'Menlo, Consolas, "Cascadia Mono", monospace',
    originalEditable: false,
    renderSideBySide: true,
    useInlineViewWhenSpaceIsLimited: true,
  })
  diff = markRaw(created)
  const modified = created.getModifiedEditor()
  attached = part.value
  // the status bar and the focus follow the right side
  attachEditor(attached, modified)
  modified.addAction({
    id: 'cyberdog.save',
    label: t('editor.save'),
    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
    run: () => void (part.value.file && saveFile(part.value.file)),
  })
  modified.addAction({
    id: 'cyberdog.close',
    label: t('editor.close'),
    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW],
    run: () => void (part.value.file && closeFile(props.session, part.value.file)),
  })
  modified.onDidFocusEditorWidget(() => focusView(state, props.index))
  show(part.value.file)
})

watch(
  () => part.value?.file,
  doc => show(doc ?? null),
)
watch(
  () => editorOptions(settings.settings),
  options => diff?.updateOptions(options),
)

onBeforeUnmount(() => {
  if (attached) attachEditor(attached, null)
  // the models belong to the doc (closed with its tab), not to the view
  diff?.setModel(null)
  diff?.dispose()
  diff = null
})
</script>

<template>
  <div ref="host" class="ed-host"></div>
</template>

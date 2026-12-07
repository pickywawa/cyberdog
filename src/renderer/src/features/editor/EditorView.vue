<script setup lang="ts">
// One view of the editor: a Monaco editor showing the file of its part. It is created with the panel and keeps,
// for each file, where it was (cursor, scroll, folds) for the next time.
import { computed, markRaw, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import { useSettings } from '../settings/settings-store'
import type { ServerSession } from '../server-tab/server-session'
import { closeFile, saveFile } from './editor-save'
import {
  attachEditor,
  editorOf,
  focusView,
  rememberView,
  viewStateOf,
  type EditorDoc,
  type EditorPart,
} from './editor-store'
import { editorOptions, loadMonaco, type CodeEditor } from './monaco'

const props = defineProps<{ session: ServerSession; index: number }>()

const state = editorOf(props.session)
const part = computed(() => state.views[props.index] as EditorPart)
const settings = useSettings()
const host = ref<HTMLElement>()
let editor: CodeEditor | null = null
/** the part the editor was attached to (a closed split removes it first) */
let attached: EditorPart | null = null

/** the status bar follows the cursor of the view with the focus */
function trackCursor(): void {
  const position = editor?.getPosition()
  if (position && state.current === props.index) state.position = { line: position.lineNumber, column: position.column }
}

function show(doc: EditorDoc | null, previous?: EditorDoc | null): void {
  if (!editor) return
  if (previous && previous !== doc && state.files.includes(previous))
    rememberView(part.value, previous, editor.saveViewState())
  editor.setModel(doc?.model ?? null)
  // a terminal log is only read
  editor.updateOptions({ readOnly: !!doc?.log })
  const saved = doc && viewStateOf(part.value, doc)
  if (saved) editor.restoreViewState(saved)
  else if (doc?.log) editor.revealLine(doc.model.getLineCount())
  trackCursor()
}

function bindKeys(monaco: Awaited<ReturnType<typeof loadMonaco>>, created: CodeEditor): void {
  const { KeyMod, KeyCode } = monaco
  // actions, not addCommand: Monaco keeps a command's keys in a service shared by every editor, so with several
  // editors (other tabs, the split) the last one created would take Ctrl+S and save its own file instead
  created.addAction({
    id: 'cyberdog.save',
    label: t('editor.save'),
    keybindings: [KeyMod.CtrlCmd | KeyCode.KeyS],
    run: () => void (part.value.file && saveFile(part.value.file)),
  })
  created.addAction({
    id: 'cyberdog.close',
    label: t('editor.close'),
    keybindings: [KeyMod.CtrlCmd | KeyCode.KeyW],
    run: () => void (part.value.file && closeFile(props.session, part.value.file)),
  })
  created.onDidFocusEditorWidget(() => {
    focusView(state, props.index)
    trackCursor()
  })
  created.onDidChangeCursorPosition(trackCursor)
}

onMounted(async () => {
  const monaco = await loadMonaco()
  if (!host.value) return
  // Monaco takes the keyboard when it is created: a terminal log gives it back (to the terminal)
  const before = document.activeElement
  const created = monaco.editor.create(host.value, {
    ...editorOptions(settings.settings),
    model: null,
    theme: 'cyberdog',
    automaticLayout: true,
    fixedOverflowWidgets: true,
    scrollBeyondLastLine: false,
    fontFamily: 'Menlo, Consolas, "Cascadia Mono", monospace',
    renderWhitespace: 'selection',
  })
  editor = markRaw(created)
  attached = part.value
  attachEditor(attached, editor)
  bindKeys(monaco, created)
  show(part.value.file)
  if (part.value.file?.log) {
    if (before instanceof HTMLElement && document.activeElement !== before) before.focus()
  } else if (state.current === props.index) editor.focus()
})

watch(
  () => part.value?.file,
  (doc, previous) => show(doc ?? null, previous),
)
watch(
  () => editorOptions(settings.settings),
  options => editor?.updateOptions(options),
)

onBeforeUnmount(() => {
  const doc = attached?.file
  if (editor && attached && doc && state.files.includes(doc)) rememberView(attached, doc, editor.saveViewState())
  if (attached) attachEditor(attached, null)
  editor?.dispose()
  editor = null
})
</script>

<template>
  <div ref="host" class="ed-host"></div>
</template>

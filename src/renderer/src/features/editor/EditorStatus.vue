<script setup lang="ts">
// Under the editor: the cursor, a warning for mixed line endings, the encoding, the line ending (click: LF ⇄ CRLF)
// and the language of the colours.
import { t } from '../../i18n'
import { setLanguage, toggleEol } from './editor-save'
import { editorAt, type EditorDoc, type EditorState } from './editor-store'
import { ENCODING_LABELS } from './editor-tabs'
import { editorLanguages } from './monaco'

const props = defineProps<{ state: EditorState; doc: EditorDoc }>()

function chooseLanguage(event: Event): void {
  void setLanguage(props.doc, (event.target as HTMLSelectElement).value)
  editorAt(props.state)?.focus()
}
</script>

<template>
  <div class="ed-status">
    <span>{{ t('editor.line_col', { line: state.position.line, col: state.position.column }) }}</span>
    <span v-if="doc.mixedEol" class="ed-warn" :title="t('editor.mixed_eol_save', { eol: doc.eol })">
      ⚠ {{ t('editor.mixed_eol') }}
    </span>
    <span class="ed-spacer"></span>
    <span :title="t('editor.encoding')">{{ ENCODING_LABELS[doc.encoding] ?? doc.encoding }}</span>
    <span v-if="doc.log" class="ed-live" :title="doc.log.file">● {{ t('termlog.live') }}</span>
    <span v-else-if="doc.diff" class="ed-live">{{ t('diff.compare') }}</span>
    <button v-else type="button" class="ed-eol" :title="t('editor.eol_toggle')" @click="toggleEol(doc)">
      {{ doc.eol }}
    </button>
    <select
      class="ed-lang"
      :title="t('editor.language')"
      :aria-label="t('editor.language')"
      :value="doc.language"
      @change="chooseLanguage"
    >
      <option v-for="[id, name] in editorLanguages" :key="id" :value="id">{{ name }}</option>
    </select>
  </div>
</template>

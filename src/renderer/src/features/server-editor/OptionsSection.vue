<script setup lang="ts">
// Other options: website, download folder, tags; the proxy of the types reached through one.
import { onMounted } from 'vue'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import EditorField from './EditorField.vue'
import StorageFieldRow from './StorageFieldRow.vue'
import { editorText } from './editor-texts'
import { injectServerEditor } from './use-server-editor'

const { state, shownFields, tags } = injectServerEditor()

onMounted(async () => {
  if (state.downloadDir) return
  const folder = await api.invoke('app:downloads').catch(() => '')
  if (!state.downloadDir) state.downloadDir = folder
})

function tagKey(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault()
    tags.addTags()
  } else if (event.key === 'Backspace' && !state.tagInput) {
    state.tags = state.tags.slice(0, -1)
  }
}
</script>

<template>
  <div class="se-grid">
    <EditorField
      v-model="state.website"
      name="website"
      :label="editorText('website')"
      icon="globe"
      type="url"
      placeholder="https://example.com"
    />
    <EditorField
      v-model="state.downloadDir"
      name="downloadDir"
      :label="editorText('downloads')"
      icon="download"
      placeholder="/Users/alex/Downloads"
    />
    <label class="se-field">
      <span class="se-label">{{ editorText('tags') }}</span>
      <span class="se-input">
        <span class="se-ic"><AppIcon name="tag" /></span>
        <input
          v-model="state.tagInput"
          name="tags"
          data-testid="server-field-tags"
          autocomplete="off"
          :placeholder="editorText('addTag')"
          @keydown="tagKey"
          @blur="tags.addTags()"
        />
      </span>
      <div class="tag-chips">
        <span v-for="tag in state.tags" :key="tag" class="server-tag">
          <span>{{ tag }}</span>
          <button type="button" :aria-label="editorText('removeTag') + ' ' + tag" @click="tags.remove(tag)">
            <AppIcon name="x" />
          </button>
        </span>
      </div>
      <small class="err" role="status">{{ tags.error.value }}</small>
    </label>
  </div>
  <div class="se-grid storage-fields">
    <template v-for="field in shownFields" :key="field.name">
      <StorageFieldRow v-if="field.tab === 'options'" v-model="state.storage[field.name]!" :field="field" />
    </template>
  </div>
</template>

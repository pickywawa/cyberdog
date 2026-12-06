<script setup lang="ts">
// SSH authentication: a password (kept in this computer's secure storage) or a key file; on a shared server, the
// choice to keep the credential synchronized with the team.
import { computed } from 'vue'
import AppIcon from '../../ui/AppIcon.vue'
import IconField from '../../ui/settings/IconField.vue'
import { editorText } from './editor-texts'
import { injectServerEditor } from './use-server-editor'

const { state, keys } = injectServerEditor()

const synced = computed(() => !!state.teamId && state.syncCredentials)
const note = computed(() => {
  if (synced.value) return editorText('syncNote')
  return state.passLocked && state.authMode === 'password' ? editorText('stored') : editorText('localSecret')
})

function changePassword(): void {
  Object.assign(state, { passLocked: false, pass: '' })
}
</script>

<template>
  <div class="se-field se-auth">
    <span class="se-label">{{ editorText('authLabel') }}</span>
    <div class="se-segment" role="tablist" :aria-label="editorText('authMethod')">
      <button
        type="button"
        role="tab"
        :aria-selected="state.authMode === 'password'"
        @click="state.authMode = 'password'"
      >
        <span><AppIcon name="key" /></span><span>{{ editorText('passwordLabel') }}</span>
      </button>
      <button type="button" role="tab" :aria-selected="state.authMode === 'key'" @click="state.authMode = 'key'">
        <span><AppIcon name="file-key" /></span><span>{{ editorText('key') }}</span>
      </button>
    </div>
    <IconField v-show="state.authMode === 'password'" icon="key">
      <input
        v-model="state.pass"
        name="pass"
        type="password"
        placeholder="••••••••"
        autocomplete="new-password"
        data-testid="server-field-pass"
        :disabled="state.passLocked"
      />
      <template #trailing>
        <button v-if="state.passLocked" type="button" class="se-trail password-change" @click="changePassword">
          {{ editorText('change') }}
        </button>
      </template>
    </IconField>
    <IconField v-show="state.authMode === 'key'" icon="file" select>
      <select
        name="sshKey"
        :aria-label="editorText('key')"
        :required="state.authMode === 'key'"
        :value="state.key"
        @change="keys.select(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in keys.options.value" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <template #trailing>
        <button
          type="button"
          class="se-trail se-trail-icon"
          :title="editorText('browseKey')"
          :aria-label="editorText('browseKey')"
          @click="keys.browse()"
        >
          <AppIcon name="folder" />
        </button>
      </template>
    </IconField>
    <small v-if="keys.status.value" class="se-key-status" :class="{ warn: keys.status.value.warn }">
      <span><AppIcon :name="keys.status.value.warn ? 'lock' : 'check'" /></span
      ><span>{{ keys.status.value.text }}</span>
    </small>
    <label v-if="state.teamId" class="credential-sync">
      <input v-model="state.syncCredentials" type="checkbox" name="syncCredentials" />
      <span>{{ editorText('sync') }}</span>
    </label>
    <small class="field-note credential-note">
      <span><AppIcon name="lock" /></span><span>{{ note }}</span>
    </small>
  </div>
</template>

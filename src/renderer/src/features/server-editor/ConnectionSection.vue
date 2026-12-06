<script setup lang="ts">
// The essentials: type, name and group, address, the fields of the other types, login and authentication.
import { t } from '../../i18n'
import IconField from '../../ui/settings/IconField.vue'
import AuthField from './AuthField.vue'
import EditorField from './EditorField.vue'
import StorageFieldRow from './StorageFieldRow.vue'
import TypePicker from './TypePicker.vue'
import { injectServerEditor } from './use-server-editor'

const { input, state, network, shownFields, isSsh } = injectServerEditor()

const NAME = { maxlength: 120 }
const HOST = { maxlength: 255, pattern: '[^\\s\\/@]+' }
const PORT = { min: 1, max: 65535, step: 1 }
const USER = { maxlength: 128 }
</script>

<template>
  <TypePicker v-model="state.type" :locked="!!input.server" />
  <div class="se-row se-row-name">
    <EditorField
      v-model="state.name"
      name="name"
      :label="t('f.name')"
      icon="server"
      placeholder="Production API"
      required
      :attrs="NAME"
    />
    <label v-if="network.groupsInScope.value.length" class="se-field">
      <span class="se-label">{{ t('f.group') }}</span>
      <IconField icon="folder" select>
        <select v-model="state.group" name="group">
          <option value="">{{ t('f.group_none') }}</option>
          <option v-for="group in network.groupsInScope.value" :key="group.id" :value="group.id">
            {{ group.name }}
          </option>
        </select>
      </IconField>
    </label>
  </div>
  <div v-show="isSsh" class="se-row se-row-address">
    <EditorField
      v-model="state.host"
      name="host"
      :label="t('f.host')"
      icon="network"
      placeholder="192.168.1.10"
      :required="isSsh"
      :attrs="HOST"
    />
    <EditorField
      v-model="state.port"
      name="port"
      :label="t('f.port')"
      icon="hash"
      type="number"
      placeholder="22"
      :required="isSsh"
      :attrs="PORT"
    />
  </div>
  <div class="se-grid storage-fields">
    <template v-for="field in shownFields" :key="field.name">
      <StorageFieldRow v-if="field.tab !== 'options'" v-model="state.storage[field.name]!" :field="field" />
    </template>
  </div>
  <div v-show="isSsh" class="se-auth-rows">
    <EditorField
      v-model="state.user"
      name="user"
      :label="t('f.user')"
      icon="user"
      placeholder="root"
      :required="isSsh"
      :attrs="USER"
    />
    <AuthField />
  </div>
</template>

<script setup lang="ts">
// A connection field of a type other than SSH (storage-fields.ts).
import type { FieldValue } from '../../ui/dialogs/form'
import IconField from '../../ui/settings/IconField.vue'
import { SERVER_FIELD_ICONS } from './server-types'
import type { StorageField } from './storage-fields'

defineProps<{ field: StorageField }>()
const value = defineModel<FieldValue>({ required: true })
</script>

<template>
  <label v-if="field.type === 'checkbox'" class="check se-check">
    <input v-model="value" type="checkbox" :name="field.name" />
    <span>{{ field.label }}</span>
  </label>
  <label v-else class="se-field">
    <span class="se-label">{{ field.label }}</span>
    <IconField :icon="SERVER_FIELD_ICONS[field.map ?? field.name] ?? 'sliders'" :select="field.type === 'select'">
      <select v-if="field.type === 'select'" v-model="value" :name="field.name">
        <option v-for="[optionValue, label] in field.options ?? []" :key="optionValue" :value="optionValue">
          {{ label }}
        </option>
      </select>
      <input
        v-else
        v-model="value as string"
        :name="field.name"
        :type="field.type ?? 'text'"
        :placeholder="field.placeholder"
        :autocomplete="field.type === 'password' ? 'new-password' : 'off'"
      />
    </IconField>
  </label>
</template>

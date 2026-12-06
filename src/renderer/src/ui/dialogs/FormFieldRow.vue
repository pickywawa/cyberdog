<script setup lang="ts">
// One field of a form dialog, with its label.
import type { FieldValue, FormField } from './form'

const props = defineProps<{ field: FormField; scope?: string; locked: boolean }>()
const value = defineModel<FieldValue>({ required: true })

/** an option of another location (team) is not offered */
const offered = (optionValue: string, scope = ''): boolean =>
  props.field.name !== 'group' || !optionValue || props.scope === undefined || scope === props.scope

async function pickFolder(): Promise<void> {
  const path = await props.field.pick?.(String(value.value))
  if (path) value.value = path
}
</script>

<template>
  <label v-if="field.type === 'checkbox'" class="check">
    <input v-model="value" type="checkbox" :disabled="locked" />
    <span>{{ field.label }}</span>
  </label>
  <label v-else-if="field.type === 'folder'">
    {{ field.label }}
    <span class="folder-field">
      <input
        v-model="value"
        type="text"
        class="folder-input"
        :placeholder="field.placeholder"
        readonly
        @click="pickFolder"
      />
      <button type="button" @click="pickFolder">{{ field.placeholder }}</button>
    </span>
  </label>
  <label v-else>
    {{ field.label }}
    <textarea
      v-if="field.type === 'textarea'"
      v-model="value as string"
      :placeholder="field.placeholder"
      :rows="field.rows ?? 12"
      spellcheck="false"
      :readonly="field.readOnly"
    ></textarea>
    <select v-else-if="field.type === 'select'" v-model="value" class="lsel full" :disabled="field.disabled">
      <template v-for="[optionValue, label, optionScope] in field.options ?? []" :key="optionValue">
        <option v-if="offered(optionValue, optionScope)" :value="optionValue">{{ label }}</option>
      </template>
    </select>
    <input
      v-else
      v-model="value as string"
      :type="field.type ?? 'text'"
      :placeholder="field.placeholder"
      :readonly="field.readOnly"
    />
  </label>
</template>

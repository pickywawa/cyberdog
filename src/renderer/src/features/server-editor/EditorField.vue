<script setup lang="ts">
// A labelled input of the server editor, behind its icon cell.
import IconField from '../../ui/settings/IconField.vue'

defineProps<{
  name: string
  label: string
  icon: string
  type?: string
  placeholder?: string
  required?: boolean
  attrs?: Record<string, string | number>
}>()
const value = defineModel<string>({ required: true })
</script>

<template>
  <label class="se-field">
    <span class="se-label">{{ label + (required ? ' *' : '') }}</span>
    <IconField :icon="icon">
      <input
        v-model="value"
        :name="name"
        :type="type ?? 'text'"
        :placeholder="placeholder"
        :required="required"
        :autocomplete="type === 'password' ? 'new-password' : 'off'"
        :data-testid="'server-field-' + name"
        v-bind="attrs"
      />
      <template #trailing><slot name="trailing" /></template>
    </IconField>
    <slot />
  </label>
</template>

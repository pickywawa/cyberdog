<script setup lang="ts">
// The form a quick action asked for (cyberdog:select / input / buttons): answers the values by variable. A single
// question with buttons is answered by a click.
import { onMounted, reactive, ref } from 'vue'
import { t } from '../../i18n'
import type { ActionField } from '@shared/actions/action-commands'
import { toast } from '../../ui/toast'

const props = defineProps<{ title: string; subtitle: string; fields: ActionField[] }>()
const emit = defineEmits<{ close: [values: Record<string, string> | null] }>()

const card = ref<HTMLFormElement>()
const values = reactive<Record<string, string>>({})
props.fields.forEach(field => {
  if (field.type === 'select') values[field.name] = field.options[0]?.value ?? ''
  if (field.type === 'input') values[field.name] = field.value
})
/** one question with buttons: a click answers */
const single = props.fields.length === 1 && props.fields[0]?.type === 'buttons'

onMounted(() => card.value?.querySelector<HTMLElement>('select, input, button')?.focus())

function choose(field: ActionField, value: string): void {
  values[field.name] = value
  if (single) emit('close', { ...values })
}

function submit(): void {
  const missing = props.fields.find(field => field.type === 'buttons' && values[field.name] === undefined)
  if (missing) return toast(t('qa.form_choose', { label: missing.label }), true)
  emit('close', { ...values })
}
</script>

<template>
  <form
    ref="card"
    class="card action-form"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @submit.prevent="submit"
  >
    <h3>{{ title }}</h3>
    <small class="dim">{{ subtitle }}</small>
    <template v-for="field in fields" :key="field.name">
      <label v-if="field.type === 'select'">
        {{ field.label }}
        <select v-model="values[field.name]" class="lsel full">
          <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <label v-else-if="field.type === 'input'">
        {{ field.label }}
        <input v-model="values[field.name]" type="text" spellcheck="false" />
      </label>
      <div v-else class="form-field">
        <span class="form-label">{{ field.label }}</span>
        <div class="form-buttons" role="radiogroup" :aria-label="field.label">
          <button
            v-for="button in field.buttons"
            :key="button.value"
            type="button"
            :class="{ chip: !single, on: !single && values[field.name] === button.value }"
            @click="choose(field, button.value)"
          >
            {{ button.label }}
          </button>
        </div>
      </div>
    </template>
    <div class="btns">
      <button type="button" @click="emit('close', null)">{{ t('btn.cancel') }}</button>
      <button v-if="!single" type="submit" class="primary">{{ t('qa.form_ok') }}</button>
    </div>
  </form>
</template>

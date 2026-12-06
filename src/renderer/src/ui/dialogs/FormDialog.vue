<script setup lang="ts">
// The dialog of formDialog(): its fields, optionally in tabs, with Cancel and the confirmation button.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../AppIcon.vue'
import FormFieldRow from './FormFieldRow.vue'
import { initialValue, whenMatches, type FormField, type FormOptions, type FormValues } from './form'

const props = defineProps<{ title: string; fields: FormField[]; okLabel: string; options: FormOptions }>()
const emit = defineEmits<{ close: [values: FormValues | null] }>()

const values = reactive<FormValues>(Object.fromEntries(props.fields.map(f => [f.name, initialValue(f)])))
const tabs = computed(() => props.options.tabs ?? [])
const activeTab = ref(tabs.value[0]?.[0])
const expanded = ref(false)
const card = ref<HTMLFormElement>()

/** the location chosen (personal or a team) when the dialog has one */
const scope = computed(() => (props.fields.some(f => f.name === 'teamId') ? String(values.teamId) : undefined))

function hidden(field: FormField): boolean {
  if (field.types && !field.types.includes(String(values.type))) return true
  return !!field.when && field.when[0] in values && !whenMatches(field.when, values[field.when[0]])
}

const lockedByScope = (field: FormField): boolean =>
  scope.value !== undefined && field.requireScope !== undefined && field.requireScope !== scope.value

/** a group of another location is not offered, and a field of another location is forced on */
watch(
  scope,
  current => {
    if (current === undefined) return
    for (const field of props.fields) {
      const option = field.name === 'group' && field.options?.find(([value]) => value === values.group)
      if (option && option[0] && (option[2] ?? '') !== current) values.group = ''
      if (lockedByScope(field)) values[field.name] = true
    }
  },
  { immediate: true },
)

const fieldsOf = (tab?: string): FormField[] => props.fields.filter(f => !tab || f.tab === tab)

function submit(): void {
  emit('close', { ...values })
}

onMounted(() => {
  const first = card.value?.querySelector<HTMLInputElement>('input, select, textarea')
  first?.focus()
  const end = props.fields[0]?.selectEnd
  if (end && first instanceof HTMLInputElement) first.setSelectionRange(0, end)
  else first?.select?.()
})
</script>

<template>
  <form
    ref="card"
    class="card"
    :class="[{ wide: options.wide, tabbed: tabs.length, expanded }, options.cls]"
    role="dialog"
    @submit.prevent="submit"
  >
    <div v-if="options.expandable" class="card-head">
      <h3>{{ title }}</h3>
      <button
        type="button"
        class="ib card-expand"
        :title="t(expanded ? 'dlg.shrink' : 'dlg.expand')"
        :aria-label="t(expanded ? 'dlg.shrink' : 'dlg.expand')"
        @click="expanded = !expanded"
      >
        <AppIcon :name="expanded ? 'minimize' : 'maximize'" />
      </button>
    </div>
    <h3 v-else>{{ title }}</h3>

    <div v-if="tabs.length" class="tab-layout">
      <nav class="tab-nav">
        <button
          v-for="[key, label, icon] in tabs"
          :key="key"
          type="button"
          :aria-selected="key === activeTab"
          @click="activeTab = key"
        >
          <span><AppIcon :name="icon" /></span><span>{{ label }}</span>
        </button>
      </nav>
      <div class="tab-pages">
        <section v-for="[key] in tabs" v-show="key === activeTab" :key="key" class="tab-page">
          <template v-for="field in fieldsOf(key)" :key="field.name">
            <FormFieldRow
              v-show="!hidden(field)"
              v-model="values[field.name]!"
              :field="field"
              :scope="scope"
              :locked="lockedByScope(field)"
            />
          </template>
        </section>
      </div>
    </div>
    <template v-for="field in tabs.length ? [] : fields" v-else :key="field.name">
      <FormFieldRow
        v-show="!hidden(field)"
        v-model="values[field.name]!"
        :field="field"
        :scope="scope"
        :locked="lockedByScope(field)"
      />
    </template>

    <div class="btns">
      <button type="button" @click="emit('close', null)">{{ t('btn.cancel') }}</button>
      <button class="primary" data-testid="dialog-submit">{{ okLabel }}</button>
    </div>
  </form>
</template>

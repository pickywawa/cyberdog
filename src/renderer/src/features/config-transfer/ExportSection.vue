<script setup lang="ts">
// One kind of entries of the export, folded, with a checkbox for all of them.
import { computed } from 'vue'
import { t } from '../../i18n'
import type { ExportItem, ExportKind } from './export-items'

const props = defineProps<{ kind: ExportKind; items: ExportItem[]; selected: Set<string> }>()
const emit = defineEmits<{ toggle: [ids: string[], on: boolean] }>()

const all = computed(() => props.items.length > 0 && props.selected.size === props.items.length)
const some = computed(() => props.selected.size > 0 && props.selected.size < props.items.length)
</script>

<template>
  <details class="config-section" :data-kind="kind">
    <summary>
      <label class="check" @click.stop>
        <input
          type="checkbox"
          :checked="all"
          :indeterminate="some"
          :disabled="!items.length"
          :aria-label="t('config.all') + ' — ' + t('config.' + kind)"
          @change="
            emit(
              'toggle',
              items.map(item => item.id),
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
        <b>{{ t('config.' + kind) }}</b>
      </label>
      <small class="dim">{{ selected.size }} / {{ items.length }}</small>
    </summary>
    <label v-for="item in items" :key="item.id" class="check config-item">
      <input
        type="checkbox"
        :checked="selected.has(item.id)"
        @change="emit('toggle', [item.id], ($event.target as HTMLInputElement).checked)"
      />
      <span>
        <span>{{ item.name }}</span>
        <small v-if="item.detail" class="dim">{{ item.detail }}</small>
      </span>
    </label>
    <p v-if="!items.length" class="dim">{{ t('config.none') }}</p>
  </details>
</template>

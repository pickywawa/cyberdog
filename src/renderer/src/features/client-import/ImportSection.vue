<script setup lang="ts">
// The servers of an import preview that are new, or that update existing ones.
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ImportItem } from './client-import'
import { itemDetail } from './import-notes'

const props = defineProps<{ title: string; items: ImportItem[]; selected: Set<number>; open: boolean }>()
const emit = defineEmits<{ toggle: [ids: number[], on: boolean] }>()

const chosen = computed(() => props.items.filter(item => props.selected.has(item.i)).length)
const checked = (event: Event): boolean => (event.target as HTMLInputElement).checked
</script>

<template>
  <details v-if="items.length" class="config-section" :open="open">
    <summary>
      <label class="check" @click.stop>
        <input
          type="checkbox"
          :aria-label="t('config.all')"
          :checked="chosen === items.length"
          :indeterminate="chosen > 0 && chosen < items.length"
          @change="
            emit(
              'toggle',
              items.map(item => item.i),
              checked($event),
            )
          "
        />
        <b>{{ title }}</b>
      </label>
      <small class="dim">{{ chosen }} / {{ items.length }}</small>
    </summary>
    <label v-for="item in items" :key="item.i" class="check config-item">
      <input type="checkbox" :checked="selected.has(item.i)" @change="emit('toggle', [item.i], checked($event))" />
      <span class="imp-item">
        <span>{{ item.name }}</span>
        <small class="dim">{{ itemDetail(item) }}</small>
      </span>
      <span v-if="item.pw === 'ok'" class="imp-pw" :title="t('imp.pw_badge')"><AppIcon name="key" /></span>
    </label>
  </details>
</template>

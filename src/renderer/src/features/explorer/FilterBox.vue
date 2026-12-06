<script setup lang="ts">
// The filter of the explorers: names to hide (wildcards) and hidden files; typing turns it on.
import { computed, onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { fileFilter, filterActive } from './file-filter'
import { shownEntries, type Pane } from './pane'

const props = defineProps<{ pane: Pane }>()
const emit = defineEmits<{ done: [] }>()

const input = ref<HTMLInputElement>()
const hidden = computed(() => props.pane.entries.length - shownEntries(props.pane).length)

function setPatterns(event: Event): void {
  Object.assign(fileFilter, { patterns: (event.target as HTMLInputElement).value, enabled: true })
}

function setDotfiles(event: Event): void {
  Object.assign(fileFilter, { dotfiles: (event.target as HTMLInputElement).checked, enabled: true })
}

onMounted(() => input.value?.focus())
</script>

<template>
  <div class="filterbox">
    <label class="check">
      <input v-model="fileFilter.enabled" type="checkbox" />
      <span>{{ t('filter.enabled') }}</span>
    </label>
    <input
      ref="input"
      :value="fileFilter.patterns"
      spellcheck="false"
      placeholder="*.log, node_modules, .DS_Store"
      @input="setPatterns"
      @keydown.escape="emit('done')"
      @keydown.enter="emit('done')"
    />
    <small class="dim">{{ t('filter.help') }}</small>
    <label class="check">
      <input type="checkbox" :checked="fileFilter.dotfiles" @change="setDotfiles" />
      <span>{{ t('filter.dotfiles') }}</span>
    </label>
    <small class="dim">{{ filterActive() ? t('filter.count', { n: hidden }) : t('filter.off') }}</small>
  </div>
</template>

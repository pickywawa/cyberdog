<script setup lang="ts">
// The keyboard shortcuts, with the keys of this computer.
import { onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { isMac } from './keyboard'
import { HELP_ROWS, keysOf } from './shortcut-help'

const emit = defineEmits<{ close: [answer: null] }>()
const ok = ref<HTMLButtonElement>()
onMounted(() => ok.value?.focus())
</script>

<template>
  <section class="card wide kb-card" role="dialog" aria-modal="true" :aria-label="t('kb.title')" tabindex="-1">
    <h3>{{ t('kb.title') }}</h3>
    <div class="kb-list">
      <div v-for="[key, action] in HELP_ROWS" :key="action" class="kb-row">
        <span>{{ t(key) }}</span>
        <span class="kb-keys">
          <kbd v-for="keys in keysOf(action, isMac)" :key="keys">{{ keys }}</kbd>
        </span>
      </div>
    </div>
    <div class="btns">
      <button ref="ok" type="button" class="primary" @click="emit('close', null)">OK</button>
    </div>
  </section>
</template>

<script setup lang="ts">
// A file already exists at the target: both sides (size, date, the newer one highlighted) and what to do, for this
// file or for all the next ones of the transfer.
import type { ConflictAction, ConflictAnswer, ConflictQuestion, ConflictSide } from '@shared/transfers/types'
import { onMounted, ref } from 'vue'
import { language, t } from '../../i18n'
import { sizeOf } from '../explorer/file-format'
import { CONFLICT_CHOICES, lastChoice, usable } from './conflicts'

const props = defineProps<{ question: ConflictQuestion }>()
const emit = defineEmits<{ close: [answer: ConflictAnswer] }>()

const choice = ref<ConflictAction>(lastChoice(props.question))
const all = ref(false)
const ok = ref<HTMLButtonElement>()
onMounted(() => ok.value?.focus())

const when = (ms?: number): string =>
  ms ? new Date(ms).toLocaleString(language(), { dateStyle: 'short', timeStyle: 'medium' }) : '—'

function sizeText(side: ConflictSide): string {
  const size = side.size ?? 0
  return size >= 1024 ? `${sizeOf(size)} (${size.toLocaleString(language())} ${t('info.bytes')})` : sizeOf(size)
}

const sides = [
  ['conflict.source', props.question.source, props.question.target],
  ['conflict.target', props.question.target, props.question.source],
] as const

const newer = (side: ConflictSide, other: ConflictSide): boolean => (side.mtime ?? 0) > (other.mtime ?? 0)
const answer = (action: ConflictAction) => emit('close', { action, all: all.value })
</script>

<template>
  <form
    class="card conflict-card"
    role="alertdialog"
    aria-modal="true"
    :aria-label="t('conflict.title')"
    @submit.prevent="answer(choice)"
  >
    <h3>{{ t(question.directory ? 'conflict.title_dir' : 'conflict.title') }}</h3>
    <div class="conflict-file">
      <b>{{ question.name }}</b>
      <small class="dim mono">{{ question.path }}</small>
    </div>
    <div class="conflict-sides">
      <div v-for="[label, side, other] in sides" :key="label" class="conflict-side">
        <b>{{ t(label) }}</b>
        <span>{{ sizeText(side) }}</span>
        <span :class="newer(side, other) ? 'conflict-newer' : 'dim'">{{ when(side.mtime) }}</span>
      </div>
    </div>
    <div class="conflict-choices">
      <label
        v-for="option in CONFLICT_CHOICES"
        :key="option"
        class="check"
        :class="{ disabled: !usable(question, option) }"
      >
        <input
          v-model="choice"
          type="radio"
          name="conflict-choice"
          :value="option"
          :disabled="!usable(question, option)"
        />
        <span>{{ t('conflict.' + option) }}</span>
      </label>
    </div>
    <label class="check"
      ><input v-model="all" type="checkbox" /><span>{{ t('conflict.all') }}</span></label
    >
    <div class="btns">
      <button type="button" class="danger-btn" @click="answer('cancel')">{{ t('conflict.cancel') }}</button>
      <button ref="ok" type="submit" class="primary">OK</button>
    </div>
  </form>
</template>

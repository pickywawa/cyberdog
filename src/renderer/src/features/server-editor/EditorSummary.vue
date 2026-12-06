<script setup lang="ts">
// The summary of the server being edited and the connection test (SSH servers).
import AppIcon from '../../ui/AppIcon.vue'
import { t } from '../../i18n'
import { editorDraft } from './editor-state'
import { editorText } from './editor-texts'
import { injectServerEditor } from './use-server-editor'

const props = defineProps<{ validate: () => boolean }>()
const { input, state, fields, summary, test, isSsh } = injectServerEditor()

function runTest(): void {
  if (test.running.value || !props.validate()) return
  void test.run(editorDraft(input, state, fields), state.mode === 'bastion')
}

const stepMark = (state: string, index: number): string => (state === 'done' ? '✓' : String(index + 1))
</script>

<template>
  <aside class="se-summary">
    <div class="se-sum-card">
      <h4>
        <span><AppIcon name="grid" /></span><span>{{ editorText('summary') }}</span>
      </h4>
      <div class="se-sum-rows">
        <div v-for="row in summary" :key="row.key" class="se-sum-row">
          <span class="se-sum-ic"><AppIcon :name="row.icon" /></span>
          <span class="se-sum-key">{{ row.label }}</span>
          <span class="se-sum-value" :title="row.value">{{ row.value }}</span>
        </div>
      </div>
      <div class="se-test">
        <button type="button" class="se-test-btn" :disabled="test.running.value || !isSsh" @click="runTest">
          <span><AppIcon name="play" /></span><span>{{ editorText('testRun') }}</span>
        </button>
        <button v-if="test.running.value" type="button" class="se-test-cancel" @click="test.cancel()">
          {{ t('btn.cancel') }}
        </button>
        <small v-if="!isSsh" class="se-test-hint">{{ editorText('testSshOnly') }}</small>
        <ol v-if="test.steps.value.length" class="bastion-test-steps">
          <li v-for="(step, index) in test.steps.value" :key="step.key" :data-step="step.key" :data-state="step.state">
            <span class="step-state">{{ stepMark(step.state, index) }}</span>
            <div>
              <b>{{ step.title }}</b><small>{{ step.text }}</small>
            </div>
          </li>
        </ol>
        <div
          v-if="test.result.shown"
          class="bastion-test-result"
          :class="test.result.ok ? 'good' : 'bad'"
          role="status"
          aria-live="polite"
        >
          {{ test.result.text }}
        </div>
      </div>
    </div>
  </aside>
</template>

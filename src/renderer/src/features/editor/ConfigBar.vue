<script setup lang="ts">
// Under the tabs, for a configuration file the editor knows: its service and its state, the actions of the profile
// and "Save and apply"; below, the output of the last action with the problems found (a click shows the line).
import { onMounted } from 'vue'
import AppIcon from '../../ui/AppIcon.vue'
import { applyConfig, loadStatus, revealLine, rollbackConfig, runConfigAction } from './config-actions'
import { actionLabel, cft, configActions, statusLevel, toggleOutput, type ConfigState } from './config-profile'
import { editorAt, type EditorDoc, type EditorState } from './editor-store'

const props = defineProps<{ state: EditorState; doc: EditorDoc; config: ConfigState }>()

onMounted(() => props.config.status === null && void loadStatus(props.doc, props.config))

function buttonText(action: string, primary: boolean): string {
  const { busy } = props.config
  const label = primary ? cft('apply') : actionLabel(action)
  return busy === action || (primary && busy === 'apply') ? cft('running', { action: label }) : label
}

function showLine(line: number): void {
  const editor = editorAt(props.state)
  if (editor) revealLine(editor, line)
}
</script>

<template>
  <div class="ed-cfg">
    <span class="ed-cfg-name"
      ><AppIcon name="cog" /><b>{{ config.profile.name }}</b></span
    >
    <span class="ed-cfg-state" :title="config.status ? config.status.unit : ''">
      <span class="dot" :class="'lv-' + statusLevel(config.status)"></span>
      <template v-if="config.status">{{ config.status.unit }} · {{ config.status.state || cft('unknown') }}</template>
    </span>
    <span class="ed-spacer"></span>
    <button
      v-for="action in configActions(config)"
      :key="action"
      type="button"
      class="chip"
      :class="{ danger: action === 'restart' }"
      :disabled="!!config.busy"
      @click="runConfigAction(doc, config, action)"
    >
      {{ buttonText(action, false) }}
    </button>
    <button
      v-if="config.profile.apply"
      type="button"
      class="chip on"
      :disabled="!!config.busy"
      :title="cft('apply_title', { action: actionLabel(config.profile.apply) })"
      @click="applyConfig(doc, config)"
    >
      {{ buttonText(config.profile.apply, true) }}
    </button>
    <button
      v-if="config.result"
      type="button"
      class="ib ed-cfg-toggle"
      :class="{ err: config.result.code !== 0 }"
      :title="cft(config.open ? 'hide_output' : 'show_output')"
      @click="toggleOutput(config)"
    >
      <AppIcon :name="config.open ? 'chevron-up' : 'chevron-down'" />
      <span v-if="config.result.problems.length">{{ config.result.problems.length }}</span>
    </button>
  </div>
  <div v-if="config.result && config.open" class="ed-cfg-out" :class="{ err: config.result.code !== 0 }">
    <div class="ed-cfg-head">
      <b>{{ config.result.title }}</b>
      <button
        v-if="config.failed && doc.previousText != null"
        type="button"
        class="chip danger"
        @click="rollbackConfig(doc, config)"
      >
        {{ cft('rollback') }}
      </button>
    </div>
    <button
      v-for="problem in config.result.problems"
      :key="problem.line"
      type="button"
      class="ed-cfg-problem"
      :class="problem.severity === 'warning' ? 'lv-warn' : 'lv-crit'"
      @click="showLine(problem.line)"
    >
      <span class="mchip">{{ cft('line', { line: problem.line }) }}</span>
      <span>{{ problem.message }}</span>
    </button>
    <pre>{{ config.result.out.trim() || cft('no_output') }}</pre>
  </div>
</template>

<script setup lang="ts">
// A line of the crontab, new or edited: its name, its schedule (presets, a live preview of the next runs) and its
// command.
import { computed, onMounted, ref } from 'vue'
import { language, t } from '../../i18n'
import { scheduleTools } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { PRESETS, relativeTime, wallDate } from './schedule-items'
import { cancelEditing, saveDraft, schedulesOf, updateDraft, wallNow } from './schedules-state'

const props = defineProps<{ session: ServerSession }>()

const state = schedulesOf(props.session)
const draft = computed(() => state.editing)
const ct = (key: string, vars?: Record<string, unknown>): string => t('cron.' + key, vars)
const nameField = ref<HTMLInputElement>()
const scheduleField = ref<HTMLInputElement>()

const preview = computed(() => {
  const expression = draft.value?.schedule ?? ''
  try {
    const schedule = scheduleTools.parseSchedule(expression)
    const now = wallNow(state)
    const runs = scheduleTools
      .nextRuns(schedule, now, 3)
      .map(run => `${wallDate(run, language())} · ${relativeTime(run, now, t)}`)
    return { ok: true, text: scheduleTools.describe(schedule, t, language()), runs }
  } catch (error) {
    const invalid =
      error instanceof scheduleTools.CronError && expression.trim()
        ? ct('invalid_field', { n: error.field + 1, value: error.value })
        : ct('invalid')
    return { ok: false, text: invalid, runs: [] }
  }
})

function usePreset(expression: string): void {
  updateDraft(props.session, { schedule: expression })
  scheduleField.value?.focus()
}

const field = (event: Event): string => (event.target as HTMLInputElement | HTMLTextAreaElement).value

onMounted(() => (draft.value?.entry ? scheduleField : nameField).value?.focus())
</script>

<template>
  <form v-if="draft" class="sched-form" @keydown.esc="cancelEditing(session)" @submit.prevent="saveDraft(session)">
    <div class="proc-detail-head">
      <b>{{ ct(draft.entry ? 'edit_title' : 'new') }}</b>
      <button type="button" class="ib" :title="t('btn.cancel')" @click="cancelEditing(session)">
        <AppIcon name="x" />
      </button>
    </div>
    <label>
      {{ ct('name') }}
      <input
        ref="nameField"
        :value="draft.name"
        :placeholder="ct('name_ph')"
        @input="updateDraft(session, { name: field($event) })"
      />
    </label>
    <label>
      {{ ct('schedule') }}
      <input
        ref="scheduleField"
        class="mono"
        spellcheck="false"
        placeholder="*/15 * * * *"
        :value="draft.schedule"
        @input="updateDraft(session, { schedule: field($event) })"
      />
    </label>
    <div class="chips">
      <button v-for="[key, expression] in PRESETS" :key="key" type="button" class="chip" @click="usePreset(expression)">
        {{ ct('p.' + key) }}
      </button>
    </div>
    <div class="sched-preview" :class="{ err: !preview.ok }" role="status">
      <b v-if="preview.ok">{{ preview.text }}</b>
      <span v-else>{{ preview.text }}</span>
      <small v-for="run in preview.runs" :key="run" class="dim">{{ run }}</small>
    </div>
    <label>
      {{ ct('command') }}
      <textarea
        class="mono"
        rows="3"
        spellcheck="false"
        placeholder="/usr/local/bin/backup.sh >> /var/log/backup.log 2>&1"
        :value="draft.command"
        @input="updateDraft(session, { command: field($event) })"
      ></textarea>
    </label>
    <small class="dim">{{ ct('command_help') }}</small>
    <div class="btns">
      <button type="button" @click="cancelEditing(session)">{{ t('btn.cancel') }}</button>
      <button class="primary" type="submit" :disabled="!preview.ok || state.saving">{{ t('btn.save') }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
// A transfer of the list: its name, its controls (priority, order, pause, cancel; or show, retry, remove), its progress.
import type { TransferPriority, TransferView } from '@shared/transfers/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { revealFile, revealLabel } from '../explorer/file-operations'
import { showConflict } from './conflicts'
import { isQueued, isUpload, percentOf, priorityOf, PRIORITIES, statusText } from './transfer-format'
import { cancelJob, clearJobs, moveJob, pauseJob, resumeJob, setPriority } from './transfers-store'

const props = defineProps<{ job: TransferView; now: number }>()

const percent = computed(() => percentOf(props.job))
const status = computed(() => statusText(props.job, { now: props.now, t, lang: language() }))

const choosePriority = (event: Event) =>
  setPriority(props.job, (event.target as HTMLSelectElement).value as TransferPriority)
</script>

<template>
  <div class="transfer-row" :data-transfer-id="job.id">
    <div class="transfer-heading">
      <span><AppIcon :name="isUpload(job) ? 'upload' : 'download'" /></span>
      <b class="transfer-name" :title="job.name">{{ job.name }}</b>
      <span class="transfer-tools">
        <button v-if="job.asking" type="button" class="chip on" @click="showConflict(job.id)">
          {{ t('transfer.answer') }}
        </button>
        <template v-if="isQueued(job)">
          <template v-if="job.state !== 'running'">
            <select
              class="transfer-priority"
              :title="t('transfer.priority')"
              :aria-label="t('transfer.priority')"
              :value="priorityOf(job)"
              @change="choosePriority"
            >
              <option v-for="[key] in PRIORITIES" :key="key" :value="key">{{ t('transfer.priority_' + key) }}</option>
            </select>
            <button
              type="button"
              class="ib"
              :title="t('transfer.up')"
              :aria-label="t('transfer.up')"
              @click="moveJob(job, -1)"
            >
              <AppIcon name="chevron-up" />
            </button>
            <button
              type="button"
              class="ib"
              :title="t('transfer.down')"
              :aria-label="t('transfer.down')"
              @click="moveJob(job, 1)"
            >
              <AppIcon name="chevron-down" />
            </button>
          </template>
          <button
            v-if="job.state === 'paused'"
            type="button"
            class="ib"
            :title="t('transfer.start')"
            :aria-label="t('transfer.start')"
            @click="resumeJob(job)"
          >
            <AppIcon name="play" />
          </button>
          <button
            v-else
            type="button"
            class="ib"
            :title="t('transfer.pause')"
            :aria-label="t('transfer.pause')"
            @click="pauseJob(job)"
          >
            <AppIcon name="pause" />
          </button>
          <button
            type="button"
            class="ib"
            :title="t('btn.cancel')"
            :aria-label="t('btn.cancel')"
            @click="cancelJob(job)"
          >
            <AppIcon name="x" />
          </button>
        </template>
        <template v-else>
          <button
            v-if="job.state === 'done' && job.local"
            type="button"
            class="ib transfer-reveal"
            :title="revealLabel()"
            :aria-label="revealLabel()"
            @click="revealFile(job.local)"
          >
            <AppIcon name="folder" />
          </button>
          <button
            v-if="job.resumable"
            type="button"
            class="ib"
            :title="t(job.state === 'error' ? 'transfer.retry' : 'transfer.resume')"
            @click="resumeJob(job)"
          >
            <AppIcon name="refresh" />
          </button>
          <button
            type="button"
            class="ib"
            :title="t('transfer.remove')"
            :aria-label="t('transfer.remove')"
            @click="clearJobs([job])"
          >
            <AppIcon name="trash" />
          </button>
        </template>
      </span>
    </div>
    <progress max="100" :value="percent" :aria-label="`${job.name} ${Math.round(percent)}%`"></progress>
    <small :class="job.state === 'error' ? 'err' : 'dim'">{{ status }}</small>
  </div>
</template>

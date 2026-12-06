<script setup lang="ts">
// A live log stream: filter by text and level, follow the new lines, counters, sudo when the logs need it, and the
// last 500 lines matching the filter (the occurrences of the text highlighted).
import { computed, nextTick, ref, watch } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { highlightParts, lineMatches, type LevelFilter } from './log-lines'
import { clearLines, restartWithSudo, setFollow, setLogFilter, type LogView } from './log-view'

const props = defineProps<{ view: LogView }>()

const LEVELS: LevelFilter[] = ['all', 'warn', 'error']
const list = ref<HTMLElement>()

const shown = computed(() =>
  props.view.lines.filter(line => lineMatches(line, props.view.text, props.view.level)).slice(-500),
)
const time = (ts: number): string => new Date(ts).toLocaleTimeString(language(), { hour12: false })

function onScroll(): void {
  const box = list.value
  if (!box) return
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 24
  if (atBottom !== props.view.follow) setFollow(props.view, atBottom)
}

function scrollDown(): void {
  void nextTick(() => {
    if (list.value && props.view.follow) list.value.scrollTop = list.value.scrollHeight
  })
}
watch([shown, () => props.view.follow], scrollDown, { immediate: true })

const onText = (event: Event): void => setLogFilter(props.view, { text: (event.target as HTMLInputElement).value })
const onLevel = (event: Event): void =>
  setLogFilter(props.view, { level: (event.target as HTMLSelectElement).value as LevelFilter })
</script>

<template>
  <div class="logview">
    <div class="ltools">
      <input class="lf" spellcheck="false" :value="view.text" :placeholder="t('log.filter_ph')" @input="onText" />
      <select class="lsel" :value="view.level" @change="onLevel">
        <option v-for="level in LEVELS" :key="level" :value="level">{{ t('log.level.' + level) }}</option>
      </select>
      <slot name="tools" />
      <button class="ib" :class="{ on: view.follow }" :title="t('log.follow')" @click="setFollow(view, true)">
        <AppIcon name="arrow-down" />
      </button>
      <button class="ib" :title="t('log.clear')" @click="clearLines(view)"><AppIcon name="trash" /></button>
    </div>
    <div class="lcount">
      <span class="mchip" :class="'lv-' + (view.errors ? 'crit' : 'idle')">{{
        t('log.errors', { n: view.errors })
      }}</span>
      <span class="mchip" :class="'lv-' + (view.warnings ? 'warn' : 'idle')">
        {{ t('log.warnings', { n: view.warnings }) }}
      </span>
      <span class="dim">{{ t('log.lines', { n: view.lines.length }) }}</span>
      <span v-if="view.state === 'live'" class="live">● {{ t('log.live') }}</span>
      <span v-else-if="view.state === 'ended'" class="dim">{{ t('log.ended', { code: view.code ?? '?' }) }}</span>
    </div>
    <div v-if="view.permission" class="lbanner">
      <span>{{ t('log.permission') }}</span>
      <button @click="restartWithSudo(view)">{{ t('log.use_sudo') }}</button>
    </div>
    <div ref="list" class="llist" @scroll="onScroll">
      <div v-for="(line, index) in shown" :key="index" class="ll" :class="'ll-' + line.lv">
        <span class="lt">{{ line.ts ? time(line.ts) : '' }}</span>
        <span v-if="line.src" class="ls">
          <template v-for="(part, i) in highlightParts(line.src, view.text)" :key="i">
            <mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template>
          </template>
        </span>
        <span class="lm">
          <template v-for="(part, i) in highlightParts(line.m, view.text)" :key="i">
            <mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template>
          </template>
        </span>
      </div>
      <div v-if="!shown.length" class="msg small">{{ t('log.waiting') }}</div>
    </div>
  </div>
</template>

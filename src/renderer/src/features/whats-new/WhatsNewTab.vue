<script setup lang="ts">
// "What's new": the release notes of every version (in English), the installed one highlighted.
import type { Changelog } from '@shared/settings/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { inlineParts, releaseDate } from './changelog-text'
import ReleaseText from './ReleaseText.vue'

const props = defineProps<{ changelog: Changelog }>()

const installedTag = computed(() => {
  const { installedOn, today } = props.changelog
  return installedOn && installedOn !== today
    ? t('whatsnew.installed_on', { date: releaseDate(installedOn, language()) })
    : t('whatsnew.installed_today')
})
</script>

<template>
  <div class="pane whatsnew">
    <div class="wn-body">
      <header class="wn-head">
        <span class="wn-icon"><AppIcon name="sparkles" /></span>
        <div>
          <h2>{{ t('whatsnew.title') }}</h2>
          <p class="note">{{ t('whatsnew.subtitle', { version: changelog.current }) }}</p>
        </div>
      </header>
      <section
        v-for="entry in changelog.entries"
        :key="entry.version"
        class="wn-version"
        :class="{ installed: entry.version === changelog.current }"
        :aria-current="entry.version === changelog.current ? 'true' : undefined"
      >
        <div class="wn-version-head">
          <h3>v{{ entry.version }}</h3>
          <span v-if="entry.version === changelog.current" class="wn-tag"
            ><AppIcon name="check" />{{ installedTag }}</span
          >
          <time :datetime="entry.date">{{ releaseDate(entry.date, language()) }}</time>
        </div>
        <ul lang="en" dir="ltr">
          <li v-for="(note, index) in entry.notes" :key="index"><ReleaseText :parts="inlineParts(note)" /></li>
        </ul>
      </section>
    </div>
  </div>
</template>

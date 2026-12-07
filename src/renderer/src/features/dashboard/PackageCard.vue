<script setup lang="ts">
// The card of the system updates in the health panel: how many (and how many fix security issues), whether a reboot
// is needed, the list of the packages, and the button that installs them all.
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { checkPackages, packagesOf, updatesText, upgradePackages } from './packages-state'

const props = defineProps<{ session: ServerSession }>()

const state = packagesOf(props.session)
const open = ref(false)
const report = computed(() => state.report)
/** security updates first */
const listed = computed(() =>
  [...(report.value?.updates ?? [])].sort((a, b) => Number(b.security) - Number(a.security)),
)
const level = computed(() => {
  if (report.value?.security) return 'warn'
  return report.value?.count ? 'idle' : 'ok'
})
</script>

<template>
  <div class="d-card pkg-card" data-testid="pkg-card">
    <div class="kv">
      <h4>{{ t('pkg.title') }}</h4>
      <button
        class="ib"
        :title="t('pkg.check')"
        :disabled="state.checking || state.upgrading"
        @click="checkPackages(session, { force: true })"
      >
        <AppIcon name="refresh" :class="{ spin: state.checking }" />
      </button>
    </div>
    <div v-if="state.error" class="alert lv-warn">
      <span><AppIcon name="alert" /></span><span>{{ state.error }}</span>
    </div>
    <small v-else-if="!report" class="dim">{{ t('pkg.checking') }}</small>
    <small v-else-if="!report.manager" class="dim">{{ t('pkg.unsupported') }}</small>
    <template v-else>
      <div class="pkg-summary">
        <span class="dot" :class="'lv-' + level"></span>
        <b data-testid="pkg-summary">{{ updatesText(report) }}</b>
        <small class="dim">{{ report.manager }}</small>
        <button
          v-if="report.count"
          class="chip"
          data-testid="pkg-install"
          :disabled="state.upgrading || state.checking"
          @click="upgradePackages(session)"
        >
          {{ state.upgrading ? t('pkg.installing') : t('pkg.install') }}
        </button>
      </div>
      <div v-if="report.reboot" class="alert lv-warn" data-testid="pkg-reboot">
        <span><AppIcon name="alert" /></span><span>{{ t('pkg.reboot') }}</span>
      </div>
      <small v-if="report.manager === 'apt' && report.count" class="dim">{{ t('pkg.apt_lists') }}</small>
      <button v-if="report.count" type="button" class="link pkg-toggle" @click="open = !open">
        {{ open ? t('pkg.hide') : t('pkg.show') }}
      </button>
      <ul v-if="open" class="pkg-list">
        <li v-for="update in listed" :key="update.name">
          <span>{{ update.name }}</span>
          <small class="dim">{{ update.version }}</small>
          <em v-if="update.security">{{ t('pkg.security') }}</em>
        </li>
      </ul>
    </template>
  </div>
</template>

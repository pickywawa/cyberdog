<script setup lang="ts">
// The databases found on the server (running first), each with where it is and how Cyberdog connects to it.
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { authText, ENGINE_ICONS, instanceTitle, sortInstances, whereText } from './db-format'
import { databasesOf, selectInstance } from './db-store'

const props = defineProps<{ session: ServerSession }>()

const state = databasesOf(props.session)
const instances = computed(() => sortInstances(state.list))
</script>

<template>
  <p class="security-note dim">{{ t('db.intro') }}</p>
  <div v-if="state.error" class="msg small err">{{ state.error }}</div>
  <div v-else-if="!state.loaded" class="msg small">{{ t('db.discovering') }}</div>
  <div v-else-if="!state.list.length" class="msg small">{{ t('db.none') }}</div>
  <template v-else>
    <div class="svc-list db-list">
      <div
        v-for="instance in instances"
        :key="instance.id"
        class="dk click"
        data-testid="db-instance"
        @click="selectInstance(session, instance.id)"
      >
        <span class="dk-ic"><AppIcon :name="ENGINE_ICONS[instance.engine]" /></span>
        <div class="svc-main">
          <b>{{ instanceTitle(instance) }}</b>
          <small class="dim">{{ whereText(instance, t) }}</small>
          <span class="dk-res">
            <span class="mchip" :class="instance.status === 'running' ? 'lv-ok' : 'lv-idle'">
              {{ t(instance.status === 'running' ? 'db.running' : 'db.stopped') }}
            </span>
            <span class="mchip lv-idle">{{ instance.source === 'docker' ? 'Docker' : t('db.service') }}</span>
            <span class="mchip" :class="instance.login ? 'lv-ok' : 'lv-idle'">{{
              authText(state.sudo, instance, t)
            }}</span>
          </span>
        </div>
        <span class="dim"><AppIcon name="chevron-right" /></span>
      </div>
    </div>
    <p v-if="state.sudo === 'no'" class="security-note dim">{{ t('db.no_sudo') }}</p>
  </template>
</template>

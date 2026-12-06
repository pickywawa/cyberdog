<script setup lang="ts">
// An instance: its head (back, name, how Cyberdog connects, the login to use), its views, and the view shown.
import type { DbInstance } from '@shared/ops/types'
import { computed, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import { loadView } from './db-browse'
import { authText, DB_VIEWS, dbKind, ENGINE_ICONS, instanceTitle, viewKey, type DbView } from './db-format'
import { databasesOf, editLogin, forgetLogin, instanceStateOf, selectInstance, setView } from './db-store'
import DbActivity from './DbActivity.vue'
import DbEditor from './DbEditor.vue'
import DbLogs from './DbLogs.vue'
import DbOverview from './DbOverview.vue'
import DbRedisData from './DbRedisData.vue'
import DbSqlData from './DbSqlData.vue'
import DbUsers from './DbUsers.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance }>()

const panel = databasesOf(props.session)
const state = computed(() => instanceStateOf(panel, props.instance.id))
const place = computed(() =>
  props.instance.source === 'docker' ? props.instance.container : ':' + props.instance.port,
)

const VIEWS = {
  overview: DbOverview,
  sql: DbEditor,
  activity: DbActivity,
  users: DbUsers,
}

const viewComponent = computed(() => {
  const view: DbView = panel.view
  if (view === 'data') return props.instance.engine === 'redis' ? DbRedisData : DbSqlData
  return view === 'logs' ? null : VIEWS[view]
})

watch(
  () => [props.instance.id, panel.view, props.instance.login?.user],
  () => void loadView(props.session),
  { immediate: true },
)
</script>

<template>
  <div class="dback">
    <button class="ib" :title="t('docker.back')" @click="selectInstance(session, null)">
      <AppIcon name="arrow-left" />
    </button>
    <span class="dk-ic"><AppIcon :name="ENGINE_ICONS[instance.engine]" /></span>
    <b>{{ instanceTitle(instance) }} · {{ place }}</b>
    <span class="mchip" :class="instance.login ? 'lv-ok' : 'lv-idle'">{{ authText(panel.sudo, instance, t) }}</span>
    <span class="dk-acts">
      <button class="ib" :title="t('db.login.title')" @click="editLogin(session, instance)">
        <AppIcon name="lock" />
      </button>
      <button v-if="instance.login" class="ib" :title="t('db.login.forget')" @click="forgetLogin(session, instance)">
        <AppIcon name="x" />
      </button>
    </span>
  </div>
  <div class="seg db-views">
    <button
      v-for="[view, icon] in DB_VIEWS[dbKind(instance)]"
      :key="view"
      :class="{ on: panel.view === view }"
      :title="t(viewKey(view, instance))"
      :data-testid="'db-view-' + view"
      @click="setView(session, view)"
    >
      <AppIcon :name="icon" /><span>{{ t(viewKey(view, instance)) }}</span>
    </button>
  </div>
  <div v-if="instance.status !== 'running'" class="alert lv-warn">
    <AppIcon name="alert" /><span>{{ t('db.stopped_note') }}</span>
  </div>
  <div class="db-pane">
    <DbLogs v-if="panel.view === 'logs'" :key="instance.id" :session="session" :instance="instance" />
    <component :is="viewComponent" v-else-if="viewComponent" :session="session" :instance="instance" :state="state" />
  </div>
</template>

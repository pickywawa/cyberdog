<script setup lang="ts">
// The keys of a Redis database (a pattern to filter them, more on demand), or the value of one (read only).
import type { DbInstance } from '@shared/ops/types'
import { computed } from 'vue'
import { language, t } from '../../i18n'
import { databaseTools } from '../../services/shared-modules'
import type { ServerSession } from '../server-tab/server-session'
import { loadRedisKeys, openRedisKey, searchRedis } from './db-browse'
import { durationText, numberText } from './db-format'
import type { InstanceState } from './db-store'
import DbRedisValue from './DbRedisValue.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const redis = computed(() => props.state.redis)
const lang = language()

const databases = computed(() => {
  const spaces = props.state.overview.value?.info ? databaseTools.keyspace(props.state.overview.value.info) : []
  const names = [...new Set(['0', ...spaces.map(space => space.name)])]
  return names.map(name => {
    const keys = spaces.find(space => space.name === name)?.keys
    return [name, `db${name}` + (keys != null ? ` (${numberText(keys, lang)})` : '')] as const
  })
})

const chooseDb = (event: Event) => searchRedis(props.session, { db: (event.target as HTMLSelectElement).value })
const search = (event: Event) =>
  searchRedis(props.session, { pattern: (event.target as HTMLInputElement).value.trim() || '*' })
</script>

<template>
  <DbRedisValue v-if="redis.key" :session="session" :state="state" />
  <template v-else>
    <div class="kube-tools">
      <select class="lsel" :title="t('db.redis_db')" :value="redis.db" @change="chooseDb">
        <option v-for="[name, label] in databases" :key="name" :value="name">{{ label }}</option>
      </select>
      <input
        class="s-filter"
        spellcheck="false"
        :value="redis.pattern === '*' ? '' : redis.pattern"
        :placeholder="t('db.redis_pattern')"
        @keydown.enter="search"
      />
    </div>
    <div v-if="redis.error" class="msg small err db-err">{{ redis.error }}</div>
    <div v-else-if="!redis.loaded" class="msg small">{{ t('dash.checking') }}</div>
    <template v-else>
      <div class="svc-list">
        <div v-if="!redis.keys.length" class="msg small">{{ t('db.no_keys') }}</div>
        <div v-for="key in redis.keys" :key="key.key" class="dk click" @click="openRedisKey(session, key.key)">
          <span class="mchip lv-idle db-type">{{ key.type }}</span>
          <div class="svc-main">
            <b :title="key.key">{{ key.key }}</b>
          </div>
          <small class="dim">{{ key.ttl >= 0 ? t('db.ttl', { time: durationText(key.ttl, t) }) : '' }}</small>
        </div>
      </div>
      <button v-if="redis.cursor !== '0'" class="chip" :disabled="redis.busy" @click="loadRedisKeys(session, false)">
        {{ redis.busy ? t('dash.checking') : t('db.more') }}
      </button>
    </template>
  </template>
</template>

<script setup lang="ts">
// The value of a Redis key, shown by its type: text, fields, members with their score, items of a list.
import { computed } from 'vue'
import { t } from '../../i18n'
import { sizeOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { openRedisKey } from './db-browse'
import { durationText, pairsOf } from './db-format'
import type { InstanceState } from './db-store'
import DbGrid from './DbGrid.vue'

const props = defineProps<{ session: ServerSession; state: InstanceState }>()

const shown = computed(() => props.state.redis.key)
const data = computed(() => shown.value?.data)

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : [])

/** [columns, rows] of a value that is not a plain string */
const table = computed((): [string[], string[][]] | null => {
  const value = data.value?.value
  switch (data.value?.type) {
    case 'hash':
      return [[t('db.field'), t('db.value')], pairsOf(value)]
    case 'zset':
      return [[t('db.member'), t('db.score')], pairsOf(value)]
    case 'list':
      return [['#', t('db.value')], list(value).map((item, i) => [String(i), item])]
    case 'set':
      return [[t('db.member')], list(value).map(item => [item])]
    default:
      return null
  }
})

/** only part of a long value is read */
const partial = computed(() => {
  const value = data.value?.value
  if (data.value?.length == null || !Array.isArray(value)) return false
  const count = data.value.type === 'hash' || data.value.type === 'zset' ? value.length / 2 : value.length
  return data.value.length > count
})
</script>

<template>
  <div v-if="shown" class="db-crumbs">
    <button class="linkish" @click="openRedisKey(session, null)">db{{ state.redis.db }}</button>
    <span class="dim">›</span>
    <b>{{ shown.key }}</b>
  </div>
  <div v-if="shown?.error" class="msg small err db-err">{{ shown.error }}</div>
  <div v-else-if="!data" class="msg small">{{ t('dash.checking') }}</div>
  <div v-else-if="data.type === 'none'" class="msg small">{{ t('db.key_gone') }}</div>
  <template v-else>
    <div class="chips">
      <span class="mchip lv-ok">{{ data.type }}</span>
      <span class="mchip lv-idle">{{
        data.ttl >= 0 ? t('db.ttl', { time: durationText(data.ttl, t) }) : t('db.no_ttl')
      }}</span>
      <span v-if="typeof data.memory === 'number'" class="mchip lv-idle">{{ sizeOf(data.memory) }}</span>
      <span v-if="data.length != null" class="mchip lv-idle">{{ t('db.length', { n: +data.length }) }}</span>
      <span class="mchip lv-idle">{{ t('db.read_only') }}</span>
    </div>
    <pre v-if="data.type === 'string'" class="kube-text">{{ data.value ?? '' }}</pre>
    <DbGrid v-else-if="table" :columns="table[0]" :rows="table[1]" />
    <pre v-else class="kube-text">{{ JSON.stringify(data.value, null, 2) }}</pre>
    <small v-if="partial" class="dim">{{ t('db.partial') }}</small>
  </template>
</template>

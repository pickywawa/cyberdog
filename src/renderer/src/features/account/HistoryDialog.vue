<script setup lang="ts">
// The versions of the shared servers (a team, the personal space, or one server), newest first, 100 at a time;
// a version can be restored by those who may change the servers.
import { computed, onMounted, ref, shallowRef } from 'vue'
import { language, t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import StandaloneDialog from '../../ui/dialogs/StandaloneDialog.vue'
import { errorText } from '../../ui/errors'
import { useServers } from '../servers/servers-store'
import { useAccount } from '../workspace/account-store'
import { teamQuery } from './team-actions'

export interface HistoryScope {
  teamId?: string
  /** one server only */
  id?: string
}

interface HistoryRow {
  id: string
  sequence: number
  at: string
  operation: string
  actorEmail?: string
  actorId?: string
  snapshot: { name: string; user: string; host: string; port: number; group?: string }
}

const PAGE = 100

const props = defineProps<{ scope: HistoryScope }>()
const emit = defineEmits<{ close: [] }>()

const servers = useServers()
const rows = shallowRef<HistoryRow[]>([])
const status = ref('')
const busy = ref(false)
const more = ref(false)
const writable = computed(() => useAccount().canWrite({ teamId: props.scope.teamId }))

const groupName = (id: string): string => servers.groups.find(group => group.id === id)?.name ?? id
const when = (row: HistoryRow): string =>
  new Date(row.at).toLocaleString(language()) + ' · ' + t('history.' + row.operation)

async function load(reset = false): Promise<void> {
  if (busy.value) return
  busy.value = true
  status.value = t('team.loading')
  try {
    const before = reset ? undefined : rows.value.at(-1)?.sequence
    const page = await teamQuery<HistoryRow[]>('history_list', {
      teamId: props.scope.teamId,
      ...(props.scope.id ? { id: props.scope.id } : {}),
      ...(before ? { before } : {}),
    })
    rows.value = reset ? page : [...rows.value, ...page]
    more.value = page.length >= PAGE
    status.value = rows.value.length ? '' : t('history.empty')
  } catch (error) {
    status.value = errorText(error)
  } finally {
    busy.value = false
  }
}

async function restore(row: HistoryRow): Promise<void> {
  if (
    busy.value ||
    !(await confirmChoice(t('history.title'), t('history.confirm'), t('history.restore'), t('btn.cancel')))
  )
    return
  try {
    await api.invoke('teams:action', 'history_restore', { teamId: props.scope.teamId, versionId: row.id })
    await load(true)
  } catch (error) {
    status.value = errorText(error)
  }
}

onMounted(() => load(true))
</script>

<template>
  <StandaloneDialog :title="t('history.title')" cls="history-dialog" @close="emit('close')">
    <div class="history-list">
      <p class="dim">{{ t('history.note') }}</p>
      <p class="dim" role="status">{{ status }}</p>
      <div>
        <article v-for="row in rows" :key="row.id" class="history-entry">
          <strong>{{ row.snapshot.name }}</strong>
          <small class="dim">{{ when(row) }}</small>
          <p>{{ row.actorEmail || t('history.unknown') }}</p>
          <small v-if="row.actorId" class="dim mono">{{ row.actorId }}</small>
          <pre>{{ row.snapshot.user }}@{{ row.snapshot.host }}:{{ row.snapshot.port }}</pre>
          <small v-if="row.snapshot.group" class="dim">{{ t('f.group') }} : {{ groupName(row.snapshot.group) }}</small>
          <button v-if="writable" type="button" class="chip" :disabled="busy" @click="restore(row)">
            {{ t('history.restore') }}
          </button>
        </article>
      </div>
      <button v-if="more" type="button" class="chip" :disabled="busy" @click="load()">{{ t('history.more') }}</button>
    </div>
  </StandaloneDialog>
</template>

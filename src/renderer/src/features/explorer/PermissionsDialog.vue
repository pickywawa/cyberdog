<script setup lang="ts">
// The permissions of a file: read from the server (owner, the accounts it knows, the mode), then saved, and for a
// folder applied to its content as well (everything, only the files or only the folders).
import type { ChmodScope, FileEntry, SystemUser } from '@shared/files/types'
import { computed, onMounted, reactive, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { connectionId } from './connection'
import { octalOf } from './file-format'
import type { Pane } from './pane'
import { hasBit, PERMISSION_CLASSES, PERMISSION_RIGHTS, SPECIAL_BITS, validMode, withBit } from './permission-bits'

const props = defineProps<{ pane: Pane; entry: FileEntry; path: string }>()
const emit = defineEmits<{ close: [saved: boolean | null] }>()

const state = reactive({
  ready: false,
  busy: false,
  mode: octalOf(props.entry.mode),
  owner: '',
  originalUid: null as number | null,
  accounts: [] as SystemUser[],
  canChangeOwner: false,
  recursive: false,
  scope: 'all' as ChmodScope,
  status: '',
  failed: false,
})
const modeInput = ref<HTMLInputElement>()

const ownerName = computed(
  () => state.accounts.find(user => String(user.uid) === state.owner)?.name ?? props.entry.owner,
)
const currentOwner = computed(() =>
  state.originalUid === null ? props.entry.owner : `${ownerName.value} (UID ${state.originalUid})`,
)
const canSave = computed(() => state.ready && !state.busy && validMode(state.mode))

const setBit = (bit: number, event: Event) =>
  (state.mode = withBit(state.mode, bit, (event.target as HTMLInputElement).checked))

function showError(error: unknown): void {
  Object.assign(state, { status: errorText(error), failed: true })
}

async function read(): Promise<void> {
  const meta = await api.invoke('sftp:ownership', await connectionId(props.pane.connection), props.path)
  const accounts = [...meta.users]
  if (!accounts.some(user => user.uid === meta.uid))
    accounts.push({ uid: meta.uid, name: String(props.entry.owner || meta.uid) })
  Object.assign(state, {
    accounts,
    owner: String(meta.uid),
    originalUid: meta.uid,
    mode: octalOf(meta.mode),
    canChangeOwner: meta.users.length > 0,
    status: t(meta.users.length ? 'perm.note' : 'perm.users_unavailable'),
    ready: true,
  })
  modeInput.value?.focus()
}

async function save(): Promise<void> {
  if (!canSave.value) return
  Object.assign(state, { busy: true, status: t('perm.saving'), failed: false })
  try {
    const id = await connectionId(props.pane.connection)
    const uid = Number(state.owner)
    await api.invoke('sftp:attributes', id, props.path, { uid, mode: state.mode })
    if (state.recursive) {
      state.status = t('perm.saving_recursive')
      const owner = uid !== state.originalUid ? uid : null
      await api.invoke('files:chmod-recursive', id, props.path, state.mode, state.scope, owner)
    }
    emit('close', true)
  } catch (error) {
    showError(error)
  } finally {
    state.busy = false
  }
}

onMounted(() => read().catch(showError))
</script>

<template>
  <form
    class="card permission-card"
    role="dialog"
    aria-modal="true"
    :aria-label="t('ctx.permissions')"
    @submit.prevent="save"
  >
    <h3>{{ t('ctx.permissions') }}</h3>
    <small class="dim permission-file">{{ path }}</small>
    <b>{{ t('perm.current_owner') }} : {{ currentOwner }}</b>
    <label>
      {{ t('perm.owner') }}
      <select v-model="state.owner" class="lsel full" :disabled="!state.canChangeOwner" :aria-label="t('perm.owner')">
        <option v-if="!state.ready" value="">{{ t('dash.checking') }}</option>
        <option v-for="user in state.accounts" :key="user.uid" :value="String(user.uid)">
          {{ user.name }} (UID {{ user.uid }})
        </option>
      </select>
    </label>
    <small class="dim">{{ t('perm.group') }} : {{ entry.group }}</small>
    <table class="permission-grid">
      <thead>
        <tr>
          <th></th>
          <th v-for="[right] in PERMISSION_RIGHTS" :key="right" scope="col">{{ t('perm.' + right) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="[who, shift] in PERMISSION_CLASSES" :key="who">
          <th scope="row">{{ t('perm.' + who) }}</th>
          <td v-for="[right, bit] in PERMISSION_RIGHTS" :key="right">
            <input
              type="checkbox"
              :disabled="!state.ready"
              :aria-label="`${t('perm.' + who)} — ${t('perm.' + right)}`"
              :checked="hasBit(state.mode, bit << shift)"
              @change="setBit(bit << shift, $event)"
            />
          </td>
        </tr>
      </tbody>
    </table>
    <label>
      {{ t('perm.octal') }}
      <input
        ref="modeInput"
        v-model="state.mode"
        maxlength="4"
        inputmode="numeric"
        pattern="[0-7]{3,4}"
        required
        :disabled="!state.ready"
        :aria-label="t('perm.octal')"
      />
    </label>
    <div class="permission-special">
      <label v-for="[name, bit] in SPECIAL_BITS" :key="name" class="check">
        <input
          type="checkbox"
          :disabled="!state.ready"
          :aria-label="name"
          :checked="hasBit(state.mode, bit)"
          @change="setBit(bit, $event)"
        />
        {{ name }}
      </label>
    </div>
    <div v-if="entry.isDir" class="permission-recursive">
      <label class="check">
        <input v-model="state.recursive" type="checkbox" :disabled="!state.ready" />
        <span>{{ t('perm.recursive') }}</span>
      </label>
      <select v-model="state.scope" class="lsel" :disabled="!state.recursive" :aria-label="t('perm.scope')">
        <option v-for="scope in ['all', 'files', 'dirs']" :key="scope" :value="scope">
          {{ t('perm.scope_' + scope) }}
        </option>
      </select>
    </div>
    <small class="dim" :class="{ err: state.failed }" role="status">{{ state.status }}</small>
    <div class="btns">
      <button type="button" :disabled="state.busy" @click="emit('close', null)">{{ t('btn.cancel') }}</button>
      <button type="submit" class="primary" :disabled="!canSave">{{ t('btn.save') }}</button>
    </div>
  </form>
</template>

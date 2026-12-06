<script setup lang="ts">
// Network access: direct, or through a bastion (jump host) of the same location, with the route and what protects it.
import { computed } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import { formDialog } from '../../ui/dialogs/form'
import IconField from '../../ui/settings/IconField.vue'
import { toast } from '../../ui/toast'
import { useServers } from '../servers/servers-store'
import { isEditing } from './editor-state'
import { editorText } from './editor-texts'
import { openServerEditor } from './open-server-editor'
import { bastionError } from './use-connection-test'
import { injectServerEditor } from './use-server-editor'

const { input, state, network, scope, error } = injectServerEditor()
const servers = useServers()
const bastionText = (key: string) => t('bastion.' + key)

const synced = computed(() => !!state.teamId && state.syncCredentials)
const SECURITY = [
  ['◇', 'trustTitle', 'trust_note'],
  ['⌘', 'keyTitle', 'auth_note'],
  ['◎', 'mfaTitle', 'mfa_note'],
  ['↗', 'routeTitle', 'no_fallback'],
] as const

function securityItem(title: string, note: string): { title: string; note: string } {
  if (title === 'keyTitle' && synced.value) return { title: editorText('syncedTitle'), note: editorText('syncNote') }
  return { title: editorText(title), note: bastionText(note) }
}

/** a new server, created in this location, becomes the bastion */
async function addBastion(): Promise<void> {
  const before = new Set(servers.servers.map(s => s.id))
  await openServerEditor(null, { seedTeamId: state.teamId })
  const added = servers.servers.find(s => !before.has(s.id) && (s.teamId ?? '') === state.teamId)
  if (added) network.chooseGateway(added.id)
}

async function resetTrust(): Promise<void> {
  const label = bastionText('reset_trust')
  const values = await formDialog(label, [{ name: 'host', label: bastionText('reset_confirm') }], label)
  if (!values || !input.server) return
  try {
    await api.invoke('bastions:forget-trust', input.server.id, values.host)
    toast(bastionText('reset_done'))
  } catch (e) {
    error.value = bastionError(e)
  }
}
</script>

<template>
  <div class="se-network">
    <div class="bastion-gateway-row">
      <label class="se-field">
        <span class="se-label se-label-info">
          {{ bastionText('network') }}
          <span class="se-info" :title="editorText('networkHelp')"><AppIcon name="info" /></span>
        </span>
        <IconField icon="network" select>
          <select
            :aria-label="bastionText('network')"
            :value="state.mode === 'bastion' ? state.bastionId : ''"
            @change="network.chooseGateway(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="option in network.gatewayOptions.value"
              :key="option.value"
              :value="option.value"
              :disabled="option.disabled"
            >
              {{ option.label }}
            </option>
          </select>
        </IconField>
      </label>
      <button type="button" class="chip se-add" @click="addBastion">
        <span><AppIcon name="plus" /></span><span>{{ bastionText('add') }}</span>
      </button>
    </div>
    <IconField v-if="network.searchShown.value" icon="search">
      <input v-model="network.search.value" :placeholder="bastionText('search')" :aria-label="bastionText('search')" />
    </IconField>
    <div v-show="state.mode === 'bastion'" class="bastion-gateway se-routed">
      <div class="bastion-meta">
        <small>{{ scope.name.value }}</small>
        <small>{{ editorText(synced ? 'syncedTag' : 'authTag') }}</small>
        <small>{{ editorText('oneHop') }}</small>
      </div>
      <div class="bastion-path">
        <template v-for="(node, index) in network.routeNodes.value" :key="index">
          <span v-if="index" class="route-arrow">→</span>
          <div class="route-node">
            <strong>{{ node.name }}</strong><small>{{ node.detail }}</small>
          </div>
        </template>
      </div>
      <p class="note">{{ synced ? editorText('routeSync') : bastionText('network_note') }}</p>
      <details class="se-security">
        <summary>
          <span><AppIcon name="shield" /></span><span>{{ editorText('securityTitle') }}</span>
          <span class="se-chev"><AppIcon name="chevron-down" /></span>
        </summary>
        <div v-for="[mark, title, note] in SECURITY" :key="title" class="bastion-security-item">
          <span>{{ mark }}</span>
          <div>
            <strong>{{ securityItem(title, note).title }}</strong>
            <p>{{ securityItem(title, note).note }}</p>
          </div>
        </div>
        <p class="note">{{ bastionText('security_note') }}</p>
        <button
          v-if="isEditing(input) && input.server?.networkAccess?.mode === 'bastion'"
          type="button"
          class="chip"
          @click="resetTrust"
        >
          {{ bastionText('reset_trust') }}
        </button>
      </details>
    </div>
  </div>
</template>

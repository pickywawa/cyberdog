<script setup lang="ts">
// Settings › Vaults: the connectors to secret vaults (changes apply at once), their entries, pinned as servers.
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { connectorForm, listConnectors, mappingForm, unlockConnector } from './vault-dialogs'
import type { VaultConnector, VaultItem } from './vault-form'
import { VAULT_PROVIDERS, vaultLogo } from './vault-providers'
import VaultItems from './VaultItems.vue'

const connectors = shallowRef<VaultConnector[]>([])
const browsing = shallowRef<{ connector: VaultConnector; items: VaultItem[] } | null>(null)
const busy = ref(false)
const message = ref('')

async function run(action: () => Promise<unknown>): Promise<void> {
  if (busy.value) return
  busy.value = true
  message.value = t('vault.working')
  try {
    await action()
    message.value = ''
  } catch (error) {
    message.value = errorText(error)
  } finally {
    busy.value = false
  }
}

const refresh = async (): Promise<void> => {
  connectors.value = await listConnectors()
}

/** a change of the connectors: the entries shown are closed, the list read again */
const change = (action: () => Promise<boolean>): Promise<void> =>
  run(async () => {
    if (!(await action())) return
    browsing.value = null
    await refresh()
  })

const browse = (connector: VaultConnector): Promise<void> =>
  run(async () => {
    browsing.value = null
    const items = await api.invoke('vaults:browse', connector.id)
    browsing.value = { connector, items }
  })

async function lock(connector: VaultConnector): Promise<boolean> {
  await api.invoke('vaults:lock', connector.id)
  return true
}

async function remove(connector: VaultConnector): Promise<boolean> {
  if (!(await confirmChoice(t('vault.remove'), t('vault.confirm_remove'), t('vault.remove'), t('btn.cancel'))))
    return false
  await api.invoke('vaults:remove', connector.id)
  return true
}

const toggleLock = (connector: VaultConnector): Promise<void> =>
  change(() => (connector.locked ? unlockConnector(connector) : lock(connector)))

let stopListening = (): void => {}
onMounted(() => {
  void run(refresh)
  // a change made elsewhere (another window, a sync): a failed reading is shown like the user's own actions
  stopListening = api.on('vaults:changed', () => void refresh().catch(error => (message.value = errorText(error))))
})
onBeforeUnmount(() => stopListening())
</script>

<template>
  <div class="vault-manager" :class="{ busy }">
    <p class="dim">{{ t('vault.intro') }}</p>
    <small class="dim">{{ t('vault.immediate') }}</small>
    <details class="vault-help">
      <summary>{{ t('vault.setup_title') }}</summary>
      <p class="note">{{ t('vault.setup') }}</p>
      <p class="note">{{ t('vault.cloud_setup') }}</p>
      <p class="note">{{ t('vault.enterprise_setup') }}</p>
    </details>
    <div class="vault-toolbar">
      <button type="button" class="primary" data-testid="vault-add" @click="change(() => connectorForm())">
        {{ t('vault.add') }}
      </button>
    </div>
    <p class="dim" role="status">{{ message }}</p>
    <div>
      <p v-if="!connectors.length" class="dim">{{ t('vault.none') }}</p>
      <section
        v-for="connector in connectors"
        :key="connector.id"
        class="vault-connector"
        data-testid="vault-connector"
      >
        <div class="vault-identity">
          <img class="vault-logo" :src="vaultLogo(connector.provider)" alt="" aria-hidden="true" />
          <div>
            <strong>{{ connector.name }}</strong>
            <small class="dim">{{ VAULT_PROVIDERS[connector.provider] }}</small>
          </div>
        </div>
        <div class="chips">
          <button type="button" class="chip" @click="browse(connector)">{{ t('vault.browse') }}</button>
          <button type="button" class="chip" @click="toggleLock(connector)">
            {{ t(connector.locked ? 'vault.unlock' : 'vault.lock') }}
          </button>
          <button type="button" class="chip" @click="change(() => connectorForm(connector))">
            {{ t('vault.edit') }}
          </button>
          <button type="button" class="chip" @click="change(() => mappingForm(connector))">
            {{ t('vault.mapping') }}
          </button>
          <button type="button" class="chip" @click="change(() => remove(connector))">{{ t('vault.remove') }}</button>
        </div>
      </section>
    </div>
    <VaultItems v-if="browsing" :key="browsing.connector.id" :connector="browsing.connector" :items="browsing.items" />
  </div>
</template>

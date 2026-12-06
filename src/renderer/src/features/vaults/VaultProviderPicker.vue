<script setup lang="ts">
// The vaults Cyberdog can read, as cards: the one clicked is the provider of the new connector.
import { t } from '../../i18n'
import { isWindows } from '../../services/api'
import StandaloneDialog from '../../ui/dialogs/StandaloneDialog.vue'
import { VAULT_PROVIDERS, vaultLogo, type VaultProvider } from './vault-providers'

const emit = defineEmits<{ close: [provider?: VaultProvider] }>()

const providers = Object.entries(VAULT_PROVIDERS) as Array<[VaultProvider, string]>
/** Remote Desktop Manager is read through PowerShell on Windows only */
const unavailable = (provider: VaultProvider): boolean => provider === 'rdm' && !isWindows
</script>

<template>
  <StandaloneDialog :title="t('vault.provider')" cls="vault-picker" @close="emit('close')">
    <div class="vault-provider-grid">
      <button
        v-for="[provider, name] in providers"
        :key="provider"
        type="button"
        class="vault-provider-card"
        :disabled="unavailable(provider)"
        :title="unavailable(provider) ? t('vault.windows_only') : ''"
        @click="emit('close', provider)"
      >
        <img class="vault-logo" :src="vaultLogo(provider)" alt="" aria-hidden="true" />
        <strong>{{ name }}</strong>
        <small class="dim">{{ t('vault.kind.' + provider) }}</small>
      </button>
    </div>
  </StandaloneDialog>
</template>

<script setup lang="ts">
// The entries of a vault, filtered by name or id; each can be pinned as a server.
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import { pinForm } from './vault-dialogs'
import type { VaultConnector, VaultItem } from './vault-form'

const props = defineProps<{ connector: VaultConnector; items: VaultItem[] }>()

const query = ref('')
const shown = computed(() => {
  const words = query.value.toLowerCase()
  return props.items.filter(item => `${item.name ?? ''} ${item.id}`.toLowerCase().includes(words))
})
</script>

<template>
  <div class="vault-items">
    <h4>{{ connector.name }}</h4>
    <input v-model="query" type="search" :placeholder="t('vault.search')" :aria-label="t('vault.search')" />
    <div class="vault-item-list">
      <div v-for="item in shown" :key="item.id" class="vault-item" data-testid="vault-item">
        <div>
          <b>{{ item.name || item.id }}</b>
          <small class="dim mono">{{ item.id }}</small>
        </div>
        <button type="button" class="chip" @click="pinForm(connector, item)">{{ t('vault.add_server') }}</button>
      </div>
      <p v-if="!items.length" class="dim">{{ t('vault.empty') }}</p>
    </div>
  </div>
</template>

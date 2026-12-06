<script setup lang="ts">
// The SSH keys panel: the keys the server accepts, then the keys of this computer with their actions.
import { onMounted } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import {
  copyText,
  generateKey,
  importKey,
  installKey,
  keyKind,
  keysOf,
  loadKeys,
  revealKey,
  useKey,
} from './keys-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = keysOf(props.session)
onMounted(() => loadKeys(props.session))
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="loadKeys(session)"><AppIcon name="refresh" /></button>
    </template>
    <p class="security-note dim">{{ t('keys.note') }}</p>
    <div class="chips">
      <button class="primary" @click="generateKey(session)">{{ t('keys.generate') }}</button>
      <button class="chip" @click="importKey(session)">{{ t('keys.import') }}</button>
    </div>
    <div class="security-list">
      <p v-if="state.error" class="err" role="alert">{{ state.error }}</p>
      <p v-if="state.busy" class="dim">{{ t('keys.working') }}</p>

      <h4>{{ t('keys.remote_title') }}</h4>
      <p v-if="state.remoteError" class="err">{{ state.remoteError }}</p>
      <template v-if="state.remote">
        <small class="dim key-location">{{ state.remote.path }}</small>
        <p v-if="!state.remote.items.length" class="dim">{{ t('keys.remote_empty') }}</p>
        <article v-for="key in state.remote.items" :key="key.fingerprint" class="d-card key-card">
          <b>{{ key.name }}</b>
          <pre class="key-fingerprint">{{ key.fingerprint }}</pre>
          <details>
            <summary>{{ t('keys.public') }}</summary>
            <pre class="key-public">{{ key.publicKey }}</pre>
          </details>
          <button class="chip" @click="copyText(key.publicKey)">{{ t('keys.copy') }}</button>
        </article>
      </template>

      <h4>{{ t('keys.local_title') }}</h4>
      <p v-if="state.loaded && !state.items.length" class="dim">{{ t('keys.empty') }}</p>
      <article v-for="key in state.items" :key="key.id" class="d-card key-card">
        <b>{{ key.name }}</b>
        <p v-if="key.error" class="err">{{ key.error }}</p>
        <div v-else>
          <small class="dim">{{ keyKind(key) }}</small>
          <pre class="key-fingerprint">{{ key.fingerprint }}</pre>
          <small class="dim key-location">{{ key.privatePath || key.publicPath }}</small>
          <details>
            <summary>{{ t('keys.public') }}</summary>
            <pre class="key-public">{{ key.publicKey }}</pre>
          </details>
          <div class="chips">
            <button class="chip" :disabled="state.busy" @click="copyText(key.publicKey)">{{ t('keys.copy') }}</button>
            <button class="chip" :disabled="state.busy" @click="copyText(key.fingerprint)">
              {{ t('keys.fingerprint') }}
            </button>
            <button class="chip" :disabled="state.busy" @click="installKey(session, key)">
              {{ t('keys.install') }}
            </button>
            <button class="chip" :disabled="state.busy || !key.hasPrivate" @click="useKey(session, key)">
              {{ t('keys.use') }}
            </button>
            <button class="chip" :disabled="state.busy" @click="revealKey(key)">{{ t('keys.reveal') }}</button>
          </div>
        </div>
      </article>
    </div>
  </PanelLayout>
</template>

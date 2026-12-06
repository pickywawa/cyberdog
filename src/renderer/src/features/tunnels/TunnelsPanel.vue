<script setup lang="ts">
// The tunnels panel: the tunnels of the server with their state, or three examples to start from.
import type { TunnelDef, TunnelType } from '@shared/workspace/types'
import { computed } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { errorText } from '../../ui/errors'
import type { ServerSession } from '../server-tab/server-session'
import PanelLayout from '../server-views/PanelLayout.vue'
import { isLoopback, isRunning, statusText, tunnelRoute } from './tunnel-route'
import { copyAddress, deleteTunnel, editTunnel, startTunnel, statusOf, stopTunnel, tunnelsOf } from './tunnels-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const serverId = computed(() => props.session.server.id)
const tunnels = computed(() => tunnelsOf(serverId.value))
const EXAMPLES: Array<[TunnelType, string]> = [
  ['local', 'tun.ex_local'],
  ['dynamic', 'tun.ex_dynamic'],
  ['remote', 'tun.ex_remote'],
]

function details(def: TunnelDef): string {
  const parts = [statusText(statusOf(def.id), t, errorText)]
  if (def.auto) parts.push(t('tun.auto_short'))
  if (!isLoopback(def.bindHost)) parts.push(t('tun.exposed_short'))
  return parts.join(' · ')
}

const copyable = (def: TunnelDef): boolean => def.type !== 'remote' && statusOf(def.id)?.state === 'active'

function copy(def: TunnelDef): void {
  const status = statusOf(def.id)
  if (status) void copyAddress(def, status)
}

const toggle = (def: TunnelDef) => (isRunning(statusOf(def.id)) ? stopTunnel(def) : startTunnel(def))
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tun.add')" @click="editTunnel(serverId, null)"><AppIcon name="plus" /></button>
    </template>
    <p class="dim small tunnel-intro">{{ t('tun.intro') }}</p>
    <div v-if="!tunnels.length" class="tunnel-empty">
      <button
        v-for="[type, example] in EXAMPLES"
        :key="type"
        type="button"
        class="tunnel-example"
        @click="editTunnel(serverId, null, type)"
      >
        <b>{{ t('tun.type_' + type) }}</b><small>{{ t(example) }}</small>
      </button>
    </div>
    <div v-for="def in tunnels" :key="def.id" class="ps-row tunnel-row" data-testid="tunnel-row">
      <span class="tunnel-dot" :class="statusOf(def.id)?.state ?? 'stopped'" :title="details(def)"></span>
      <div class="svc-main">
        <b>{{ def.name || t('tun.type_' + def.type) }}</b>
        <small class="mono">{{ tunnelRoute(def, statusOf(def.id)) }}</small>
        <small :class="statusOf(def.id)?.state === 'error' ? 'err' : 'dim'">{{ details(def) }}</small>
      </div>
      <span class="svc-btns">
        <button v-if="copyable(def)" class="ib" :title="t('tun.copy')" @click="copy(def)">
          <AppIcon name="copy" />
        </button>
        <button class="ib" :title="t(isRunning(statusOf(def.id)) ? 'tun.stop' : 'tun.start')" @click="toggle(def)">
          <AppIcon :name="isRunning(statusOf(def.id)) ? 'stop' : 'play'" />
        </button>
        <button class="ib" :title="t('qa.edit')" @click="editTunnel(serverId, def)"><AppIcon name="pencil" /></button>
        <button class="ib" :title="t('qa.delete')" @click="deleteTunnel(def)"><AppIcon name="trash" /></button>
      </span>
    </div>
  </PanelLayout>
</template>

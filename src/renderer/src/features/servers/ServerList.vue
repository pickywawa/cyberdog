<script setup lang="ts">
// The list of the sidebar (#servers), built by buildServerList from the servers, the groups and the search.
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { useTabs } from '../tabs/tabs-store'
import { useAccount } from '../workspace/account-store'
import GroupRow from './GroupRow.vue'
import ServerRow from './ServerRow.vue'
import { serverDrag } from './server-drag'
import { serverHooks } from './server-hooks'
import { buildServerList } from './server-list'
import { useServers } from './servers-store'

const servers = useServers()
const account = useAccount()
const tabs = useTabs()
const overNoGroup = ref(false)

const rows = computed(() =>
  buildServerList({
    servers: servers.servers,
    groups: servers.groups,
    query: servers.query,
    scopes: account.scopes,
    labels: {
      favorites: t('fav.title'),
      noGroup: t('grp.none'),
      localList: t('team.local_list'),
      pending: '…',
    },
  }),
)

const activeServerId = computed(() => tabs.active?.server?.id)

function dropOnNoGroup(): void {
  overNoGroup.value = false
  const moved = serverDrag.serverId && servers.find(serverDrag.serverId)
  if (moved) void servers.moveToGroup(moved, '')
}
</script>

<template>
  <ul id="servers">
    <template v-for="row in rows" :key="row.key">
      <ServerRow
        v-if="row.kind === 'server'"
        :server="row.server"
        :in-group="row.inGroup"
        :active="row.server.id === activeServerId"
      />
      <GroupRow v-else-if="row.kind === 'group'" :group="row.group" :count="row.count" :collapsed="row.collapsed" />
      <li v-else-if="row.kind === 'line'" class="sep-line"></li>
      <li v-else-if="row.kind === 'no-match'" class="srv-empty">{{ t('srvs.no_match') }}</li>
      <li v-else-if="row.kind === 'vault'" class="sep-label team-separator vault-section">
        <img
          v-if="serverHooks.vaultLogo(row.provider)"
          class="vault-logo"
          :src="serverHooks.vaultLogo(row.provider)"
          alt=""
          aria-hidden="true"
        />
        <span>{{ row.text }}</span>
      </li>
      <li v-else-if="row.style === 'favorites'" class="sep-label">
        <AppIcon name="star" /><span>{{ row.text }}</span>
      </li>
      <li
        v-else-if="row.dropToNoGroup"
        class="sep-label plain"
        :class="{ over: overNoGroup }"
        @dragover="serverDrag.serverId && ($event.preventDefault(), (overNoGroup = true))"
        @dragleave="overNoGroup = false"
        @drop.prevent="dropOnNoGroup"
      >
        <span>{{ row.text }}</span>
      </li>
      <li v-else class="sep-label" :class="row.style === 'team' ? 'team-separator' : 'plain'">
        <span>{{ row.text }}</span>
      </li>
    </template>
  </ul>
</template>

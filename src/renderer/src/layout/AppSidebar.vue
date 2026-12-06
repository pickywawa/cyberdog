<script setup lang="ts">
// The sidebar: the brand and version, the server list with its tools, the footer (theme, language, settings).
import { nextTick, ref } from 'vue'
import iconUrl from '../assets/icon.svg'
import { LANGS, t, useI18n } from '../i18n'
import AppIcon from '../ui/AppIcon.vue'
import { openMenuAt, type MenuEntry } from '../ui/menu/menu'
import { loadSize, saveSize, setSizeVariable, startResize } from '../ui/resize'
import { useClientImport } from '../features/client-import/client-import'
import { exportConfiguration, importConfiguration } from '../features/config-transfer/config-transfer'
import { groupForm } from '../features/servers/server-actions'
import { serverHooks } from '../features/servers/server-hooks'
import ServerList from '../features/servers/ServerList.vue'
import { useServers } from '../features/servers/servers-store'
import { openSettings } from '../features/settings/open-settings'
import { useSettings } from '../features/settings/settings-store'
import { THEME_IDS, THEMES } from '../features/settings/theme'
import { sidebarTools } from './sidebar-tools'
import UpdateBadge from '../features/updates/UpdateBadge.vue'
import { useUpdate } from '../features/updates/update-store'
import { hasReleaseNotes, openWhatsNew } from '../features/whats-new'

const servers = useServers()
const settings = useSettings()
const update = useUpdate()
const clientImport = useClientImport()
const { lang } = useI18n()
const sidebar = ref<HTMLElement>()
const searchInput = ref<HTMLInputElement>()

setSizeVariable('sbw', loadSize('sbw', 290))

async function toggleSearch(open = !servers.searching): Promise<void> {
  servers.searching = open
  if (!open) servers.query = ''
  await nextTick()
  if (open) searchInput.value?.focus()
}

function importMenu(event: MouseEvent): void {
  const items: MenuEntry[] = [
    { label: t('menu.import_zip'), icon: 'archive', run: () => void importConfiguration() },
    '-',
    ...clientImport.menuItems(),
  ]
  openMenuAt(event.currentTarget as Element, items)
}

function themeMenu(event: MouseEvent): void {
  const items = THEME_IDS.map(id => ({
    label: t('theme.' + id),
    swatch: THEMES[id],
    checked: id === settings.settings.theme,
    run: () => void settings.update({ theme: id }),
  }))
  openMenuAt(event.currentTarget as Element, items, { up: true })
}

function languageMenu(event: MouseEvent): void {
  const items = Object.entries(LANGS).map(([code, name]) => ({
    label: name,
    checked: code === lang.value,
    run: () => void settings.update({ lang: code }),
  }))
  openMenuAt(event.currentTarget as Element, items, { up: true })
}

function resize(event: MouseEvent): void {
  startResize(event, {
    min: 200,
    max: 480,
    get: () => sidebar.value?.offsetWidth ?? 290,
    set: width => setSizeVariable('sbw', width),
    done: () => saveSize('sbw', sidebar.value?.offsetWidth ?? 290),
  })
}
</script>

<template>
  <aside id="sidebar" ref="sidebar">
    <div class="brand">
      <img :src="iconUrl" alt="" />
      <span class="brand-name">Cyberdog</span>
      <span
        id="app-version"
        class="app-version"
        :class="{ clickable: hasReleaseNotes }"
        :title="hasReleaseNotes ? t('whatsnew.title') : undefined"
        @click="hasReleaseNotes && openWhatsNew()"
      >
        {{ update.version ? 'v' + update.version : '' }}
      </span>
      <UpdateBadge />
    </div>
    <div class="side-head">
      <span data-testid="servers-heading">{{ t('app.servers') }}</span>
      <div class="actions">
        <button class="ib" :class="{ on: servers.searching }" :title="t('srvs.search')" @click="toggleSearch()">
          <AppIcon name="search" />
        </button>
        <button class="ib" :title="t('grp.new')" @click="groupForm()"><AppIcon name="folder-plus" /></button>
        <button class="ib" :title="t('btn.sort')" @click="servers.sortByName()"><AppIcon name="sort" /></button>
        <button class="ib" :title="t('btn.export')" @click="exportConfiguration()"><AppIcon name="upload" /></button>
        <button class="ib" :title="t('btn.import')" @click="importMenu"><AppIcon name="download" /></button>
        <button class="ib accent" :title="t('btn.add')" @click="serverHooks.edit(null)"><AppIcon name="plus" /></button>
      </div>
    </div>
    <div v-if="servers.searching" class="srv-search">
      <input
        ref="searchInput"
        v-model="servers.query"
        spellcheck="false"
        :placeholder="t('srvs.search_ph')"
        @keydown.esc.stop="toggleSearch(false)"
      />
    </div>
    <ServerList />
    <div class="side-foot">
      <button class="ib lab" :title="t('theme')" @click="themeMenu">
        <span><AppIcon name="palette" /></span><span class="lbl">{{ t('theme.' + settings.settings.theme) }}</span>
      </button>
      <button class="ib lab" :title="t('language')" @click="languageMenu">
        <span><AppIcon name="globe" /></span><span class="lbl">{{ LANGS[lang] }}</span>
      </button>
      <template v-for="tool in sidebarTools" :key="tool.icon">
        <button v-if="tool.shown()" class="ib" :title="t(tool.title)" @click="tool.run()">
          <AppIcon :name="tool.icon" />
        </button>
      </template>
      <button class="ib" :title="t('btn.settings')" @click="openSettings()"><AppIcon name="cog" /></button>
    </div>
    <div id="sb-rz" class="rz" @mousedown="resize"></div>
  </aside>
</template>

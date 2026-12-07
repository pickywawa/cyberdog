<script setup lang="ts">
// Settings: a page per subject, chosen in the list on the left; Save applies the whole draft.
import { computed, reactive, ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import EditorPage from './pages/EditorPage.vue'
import ExplorerPage from './pages/ExplorerPage.vue'
import TerminalPage from './pages/TerminalPage.vue'
import GeneralPage from './pages/GeneralPage.vue'
import ServersPage from './pages/ServersPage.vue'
import { saveSettings } from './save-settings'
import { draftOf } from './settings-draft'
import { settingsPages } from './settings-pages'
import { useSettings } from './settings-store'

const props = defineProps<{ initialPage?: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useSettings()
const draft = ref(draftOf(store.settings))
const pages = computed(() => settingsPages)
const current = ref(pages.value.find(p => p.name === props.initialPage)?.name ?? 'general')
/** pages of other features are mounted when first shown, then kept */
const mounted = reactive(new Set([current.value]))
const saving = ref(false)

function show(name: string): void {
  current.value = name
  mounted.add(name)
}

/** arrows, Home and End move between the pages */
function moveWithKeys(event: KeyboardEvent, index: number): void {
  const count = pages.value.length
  const targets: Record<string, number> = {
    ArrowDown: (index + 1) % count,
    ArrowUp: (index - 1 + count) % count,
    Home: 0,
    End: count - 1,
  }
  const next = targets[event.key]
  if (next === undefined) return
  event.preventDefault()
  const page = pages.value[next]
  if (!page) return
  show(page.name)
  document.getElementById('settings-tab-' + page.name)?.focus()
}

async function save(): Promise<void> {
  saving.value = true
  if (await saveSettings(draft.value)) emit('close')
  saving.value = false
}
</script>

<template>
  <section class="card settings-card" role="dialog" aria-modal="true" :aria-label="t('settings.title')">
    <div class="settings-head">
      <div class="se-head-icon"><AppIcon name="cog" /></div>
      <div class="server-editor-title">
        <h3>{{ t('settings.title') }}</h3>
        <small>{{ t('settings.subtitle') }}</small>
      </div>
      <button type="button" class="ib" :title="t('btn.cancel')" :aria-label="t('btn.cancel')" @click="emit('close')">
        <AppIcon name="x" />
      </button>
    </div>
    <div class="settings-layout">
      <nav class="settings-nav" role="tablist" :aria-label="t('settings.title')" aria-orientation="vertical">
        <button
          v-for="(page, index) in pages"
          :id="'settings-tab-' + page.name"
          :key="page.name"
          type="button"
          class="settings-nav-item se-nav-item"
          :class="{ active: page.name === current }"
          role="tab"
          :aria-controls="'settings-page-' + page.name"
          :aria-selected="page.name === current"
          :tabindex="page.name === current ? 0 : -1"
          @click="show(page.name)"
          @keydown="moveWithKeys($event, index)"
        >
          <span class="se-sec-ic"><AppIcon :name="page.icon" /></span>
          <span class="se-nav-text"
            ><strong>{{ t(page.label) }}</strong></span
          >
        </button>
      </nav>
      <div class="settings-panels">
        <template v-for="page in pages" :key="page.name">
          <div
            v-if="mounted.has(page.name)"
            v-show="page.name === current"
            :id="'settings-page-' + page.name"
            class="settings-page se-section"
            style="display: flex; flex-direction: column; gap: 12px"
            role="tabpanel"
            :aria-labelledby="'settings-tab-' + page.name"
          >
            <div class="se-section-head">
              <span class="se-sec-ic"><AppIcon :name="page.icon" /></span>
              <div class="se-head-text">
                <h4>{{ t(page.label) }}</h4>
                <p>{{ t('settings.desc.' + page.name) }}</p>
              </div>
            </div>
            <GeneralPage v-if="page.name === 'general'" v-model="draft" />
            <ServersPage v-else-if="page.name === 'servers'" v-model="draft" @page="show" />
            <ExplorerPage
              v-else-if="page.name === 'explorer' || page.name === 'transfers'"
              v-model="draft"
              :page="page.name"
            />
            <TerminalPage v-else-if="page.name === 'terminal'" v-model="draft" />
            <EditorPage v-else-if="page.name === 'editor'" v-model="draft" />
            <component :is="page.component" v-else-if="page.editsDraft" v-model="draft" />
            <component :is="page.component" v-else />
          </div>
        </template>
      </div>
    </div>
    <div class="btns">
      <button type="button" @click="emit('close')">{{ t('btn.cancel') }}</button>
      <button type="button" class="primary settings-save" :disabled="saving" @click="save">
        <span><AppIcon name="save" /></span><span>{{ t('btn.save') }}</span>
      </button>
    </div>
  </section>
</template>

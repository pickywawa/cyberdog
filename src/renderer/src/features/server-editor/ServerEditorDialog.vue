<script setup lang="ts">
// The server editor: a page per section (connection, behavior, bastion, options) chosen in the navigation, beside a
// live summary with the connection test.
import { nextTick, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import AppIcon from '../../ui/AppIcon.vue'
import StandaloneDialog from '../../ui/dialogs/StandaloneDialog.vue'
import LaunchSection from '../actions/LaunchSection.vue'
import BastionSection from './BastionSection.vue'
import ConnectionSection from './ConnectionSection.vue'
import EditorSummary from './EditorSummary.vue'
import OptionsSection from './OptionsSection.vue'
import ServerLocation from './ServerLocation.vue'
import { isEditing, type EditorInput } from './editor-state'
import { editorText } from './editor-texts'
import {
  provideServerEditor,
  saveServer,
  unlockPasswordOnNewAddress,
  useServerEditor,
  type SectionKey,
} from './use-server-editor'

const props = defineProps<{ input: EditorInput; guard: { set(saving: boolean): void } }>()
const emit = defineEmits<{ close: [] }>()

const editor = useServerEditor(props.input)
provideServerEditor(editor)
unlockPasswordOnNewAddress(editor)
const { state, sections, active, error, scope, isSsh, test } = editor
const form = ref<HTMLFormElement>()
const scroller = ref<HTMLElement>()
const saving = ref(false)
const editing = isEditing(props.input)

function goTo(key: SectionKey): void {
  active.value = key
  if (scroller.value) scroller.value.scrollTop = 0
}

/** the tags typed are added; an invalid field shows its section and its message */
function validate(): boolean {
  if (!editor.tags.addTags()) {
    goTo('options')
    return false
  }
  for (const key of ['name', 'host', 'user'] as const) state[key] = state[key].trim()
  const invalid = [...(form.value?.querySelectorAll<HTMLInputElement>('input, select') ?? [])].find(
    element => !element.checkValidity(),
  )
  if (!invalid) return true
  const section = invalid.closest<HTMLElement>('[data-section]')?.dataset.section as SectionKey | undefined
  if (section) goTo(section)
  void nextTick(() => requestAnimationFrame(() => invalid.reportValidity()))
  return false
}

async function submit(): Promise<void> {
  if (saving.value || test.running.value || !validate()) return
  saving.value = true
  props.guard.set(true)
  error.value = ''
  const saved = await saveServer(editor)
  saving.value = false
  props.guard.set(false)
  if (saved) emit('close')
}

function cancel(): void {
  if (!saving.value) emit('close')
}

// the Mac App Store edition's own page: the README presents the features of the GitHub edition
const HELP_URL = __MAS__
  ? 'https://pickywawa.github.io/cyberdog/mac/support.html'
  : 'https://github.com/pickywawa/cyberdog#readme'
const openHelp = (): Promise<void> => api.invoke('link:open', HELP_URL).catch(() => {})
</script>

<template>
  <StandaloneDialog
    :title="t(editing ? 'form.edit_title' : 'form.add_title')"
    cls="bastion-dialog server-editor-dialog"
    @close="cancel"
  >
    <template #head>
      <div class="se-head-icon"><AppIcon name="server" /></div>
      <div class="server-editor-title">
        <h3>{{ t(editing ? 'form.edit_title' : 'form.add_title') }}</h3>
        <small>{{ editorText(editing ? 'editSub' : 'createSub') }}</small>
      </div>
      <ServerLocation v-if="scope.signedIn.value && isSsh" />
    </template>
    <form ref="form" class="bastion-editor server-editor" novalidate :aria-busy="saving" @submit.prevent="submit">
      <div class="se-layout">
        <nav class="se-nav" :aria-label="editorText('summary')">
          <button
            v-for="section in sections"
            :key="section.key"
            type="button"
            class="se-nav-item"
            :class="{ active: section.key === active }"
            :aria-current="section.key === active ? 'page' : undefined"
            @click="goTo(section.key)"
          >
            <span class="se-sec-ic"><AppIcon :name="section.icon" /></span>
            <span class="se-nav-text"
              ><strong>{{ section.title }}</strong
              ><small>{{ section.sub }}</small></span
            >
          </button>
        </nav>
        <div class="se-main">
          <div ref="scroller" class="se-scroll">
            <section
              v-for="section in sections"
              v-show="section.key === active"
              :key="section.key"
              class="se-section"
              :aria-label="section.title"
              :data-section="section.key"
            >
              <div class="se-section-head">
                <span class="se-sec-ic"><AppIcon :name="section.icon" /></span>
                <div class="se-head-text">
                  <h4>{{ section.title }}</h4>
                  <p>{{ section.desc }}</p>
                </div>
              </div>
              <div class="se-section-body">
                <ConnectionSection v-if="section.key === 'connection'" />
                <LaunchSection
                  v-else-if="section.key === 'behavior'"
                  v-model="state.launch"
                  :server="editing ? input.server : null"
                />
                <BastionSection v-else-if="section.key === 'bastion'" />
                <OptionsSection v-else />
              </div>
            </section>
          </div>
          <p class="err" role="alert">{{ error }}</p>
          <div v-if="saving" class="server-editor-busy" role="status" aria-live="polite">
            <span class="server-spinner"></span>
            <span>{{ editorText(state.teamId ? 'saveCloud' : 'saveLocal') }}</span>
          </div>
        </div>
        <EditorSummary :validate="validate" />
      </div>
      <footer class="btns server-editor-foot">
        <button type="button" class="se-help" @click="openHelp">
          <span><AppIcon name="help" /></span><span>{{ editorText('help') }}</span>
        </button>
        <div>
          <button type="button" @click="cancel">{{ t('btn.cancel') }}</button>
          <button type="submit" class="primary" data-testid="dialog-submit" :disabled="saving">
            <span><AppIcon name="save" /></span><span>{{ t('btn.save') }}</span>
          </button>
        </div>
      </footer>
    </form>
  </StandaloneDialog>
</template>

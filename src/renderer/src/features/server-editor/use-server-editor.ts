// The server editor: its state and the parts that read it (location, network, keys, test, summary), shared by its
// components through provide/inject.
import { computed, inject, provide, reactive, ref, watch, type InjectionKey } from 'vue'
import { t } from '../../i18n'
import { launchPrefs, saveLaunchPrefs } from '../actions/launch'
import { useServers } from '../servers/servers-store'
import { editorDraft, initialState, isEditing, mergeTags, type EditorInput } from './editor-state'
import { editorText } from './editor-texts'
import { storageFields, storageFieldShown } from './storage-fields'
import { useConnectionTest, bastionError } from './use-connection-test'
import { useKeys } from './use-keys'
import { useNetwork } from './use-network'
import { useScope } from './use-scope'
import { useSummary } from './use-summary'

export type SectionKey = 'connection' | 'behavior' | 'bastion' | 'options'

const SECTION_ICONS: Record<SectionKey, string> = {
  connection: 'server',
  behavior: 'zap',
  bastion: 'shield',
  options: 'sliders',
}

const sectionTexts = (key: SectionKey) => {
  const name = key.charAt(0).toUpperCase() + key.slice(1)
  return { title: editorText('sec' + name), sub: editorText(`sec${name}Sub`), desc: editorText(`sec${name}Desc`) }
}

function createState(input: EditorInput) {
  const s = input.server
  const keep = s?.hasPass ? t(input.duplicate ? 'f.pass_same' : 'f.pass_keep') : t('f.pass_ph')
  const fields = storageFields(s ?? {}, keep)
  const launch = s?.id ? launchPrefs(s.id) : {}
  const state = reactive(initialState(input, fields, launch, name => t('srv.copy_name', { name })))
  return { fields, state }
}

function useTags(state: ReturnType<typeof createState>['state']) {
  const error = ref('')
  function addTags(): boolean {
    const next = mergeTags(state.tags, state.tagInput)
    if (!next) {
      error.value = editorText('tagsLimit')
      return false
    }
    Object.assign(state, { tags: next, tagInput: '' })
    error.value = ''
    return true
  }
  return { error, addTags, remove: (tag: string) => (state.tags = state.tags.filter(v => v !== tag)) }
}

export function useServerEditor(input: EditorInput) {
  const { fields, state } = createState(input)
  const error = ref('')
  const s = input.server
  const scope = useScope(state)
  const network = useNetwork(state, isEditing(input) ? s?.id : undefined)
  const hasStoredKey = !!(s?.hasSyncedCredential || s?.hasStoredKey) && s.authMode === 'key'
  const keys = useKeys(state, hasStoredKey, message => (error.value = message))
  const test = useConnectionTest()
  const tags = useTags(state)
  const isSsh = computed(() => state.type === 'ssh')
  const summary = useSummary(state, fields, { keys, network, scope })
  const shownFields = computed(() => fields.filter(f => storageFieldShown(f, { type: state.type, ...state.storage })))

  const sections = computed(() =>
    (['connection', 'behavior', 'bastion', 'options'] as const)
      .filter(key => isSsh.value || (key !== 'behavior' && key !== 'bastion'))
      .map(key => ({ key, icon: SECTION_ICONS[key], ...sectionTexts(key) })),
  )
  const active = ref<SectionKey>('connection')

  /** another type: only SSH servers have a route, a key, a location */
  watch(isSsh, ssh => {
    if (!ssh) Object.assign(state, { mode: 'direct', authMode: 'password', teamId: '', bastionId: '' })
    if (!sections.value.some(sec => sec.key === active.value)) active.value = 'connection'
  })

  return {
    input,
    state,
    fields,
    shownFields,
    error,
    scope,
    network,
    keys,
    test,
    tags,
    summary,
    isSsh,
    sections,
    active,
  }
}

export type ServerEditor = ReturnType<typeof useServerEditor>

const EDITOR: InjectionKey<ServerEditor> = Symbol('server-editor')

export const provideServerEditor = (editor: ServerEditor): void => provide(EDITOR, editor)

export function injectServerEditor(): ServerEditor {
  const editor = inject(EDITOR)
  if (!editor) throw new Error('The server editor is not provided')
  return editor
}

/** a password saved for the old address is not sent to a new one: changing the address asks for it again */
export function unlockPasswordOnNewAddress(editor: ServerEditor): void {
  const s = editor.input.server
  if (!s || !isEditing(editor.input)) return
  const stop = watch(
    () => [editor.state.host, editor.state.port, editor.state.user],
    ([host, port, user]) => {
      if (host === s.host && String(port) === String(s.port) && user === (s.user ?? '')) return
      if (editor.state.passLocked) Object.assign(editor.state, { passLocked: false, pass: '' })
      stop()
    },
  )
}

/** -> saved */
export async function saveServer(editor: ServerEditor): Promise<boolean> {
  const servers = useServers()
  const { input, state, fields } = editor
  const draft = editorDraft(input, state, fields)
  const before = new Set(servers.servers.map(server => server.id))
  try {
    const saved = await servers.save(draft)
    const id = isEditing(input) ? input.server?.id : saved.find(server => !before.has(server.id))?.id
    await saveLaunchPrefs(id, state.type === 'ssh' ? state.launch : {})
    return true
  } catch (error) {
    editor.error.value = bastionError(error)
    return false
  } finally {
    if (!state.passLocked) state.pass = ''
  }
}

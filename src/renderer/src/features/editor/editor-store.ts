// The files open in the editor of a server tab: several at once, one tab each, shown in one view or two side by side
// (split). The models (the text and its undo history) live here; the views come and go with the panel and keep
// where they were in each file.
import { markRaw, nextTick, toRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { languageFor } from '@shared/editor/languages'
import { toast, toastError } from '../../ui/toast'
import { sizeOf } from '../explorer/file-format'
import { connectionId } from '../explorer/connection'
import { editWith } from '../explorer/file-operations'
import type { Pane } from '../explorer/pane'
import { isShell } from '../servers/server-labels'
import { openPanel } from '../server-views/panel-state'
import { perSession } from '../server-views/session-state'
import { sessionOfPane, showSession } from '../server-tab/open-server'
import type { ServerSession } from '../server-tab/server-session'
import { newConfig, type ConfigState } from './config-profile'
import { loadMonaco, type CodeEditor, type MonacoApi, type TextModel, type ViewState } from './monaco'

export type LineEnding = 'LF' | 'CRLF'

export interface EditorDoc {
  id: string
  pane: Pane
  path: string
  name: string
  model: TextModel
  encoding: string
  eol: LineEnding
  language: string
  /** several line endings in the file: saving writes a single kind (asked once) */
  mixedEol: boolean
  mixedOk: boolean
  /** the date seen on the server: a file changed meanwhile is not overwritten without asking */
  mtime: number
  /** the version of the model saved, and the current one (unsaved changes when they differ) */
  saved: number
  version: number
  /** the text on the server, and the one before the last save (to put it back) */
  diskText: string
  previousText: string | null
  /** a configuration file the editor can check and apply (nginx, sshd…) */
  config: ConfigState | null
  /** a terminal log of this computer, shown read-only while it grows (log-docs.ts); `size`: the bytes read */
  log: { file: string; size: number } | null
  /** two texts side by side (diff-docs.ts): `model` is the right one, `original` the left one; `live`: the right
   * one is the text of that open file (editable, saved with it) */
  diff: { original: TextModel; live: EditorDoc | null } | null
}

/** a view of the editor: the file it shows */
export interface EditorPart {
  file: EditorDoc | null
}

export interface EditorState {
  files: EditorDoc[]
  views: EditorPart[]
  /** the view with the focus: the tab bar, the status and the actions are its */
  current: number
  position: { line: number; column: number }
}

export const editorOf = perSession<EditorState>(() => ({
  files: [],
  views: [{ file: null }],
  current: 0,
  position: { line: 1, column: 1 },
}))

export const isDirty = (doc: EditorDoc): boolean => doc.version !== doc.saved
export const dirtyFiles = (session: ServerSession): EditorDoc[] => editorOf(session).files.filter(isDirty)
export const activeDoc = (state: EditorState): EditorDoc | null => state.views[state.current]?.file ?? null

/** the editors on screen, by view, and where each view was in each file */
const instances = new Map<EditorPart, CodeEditor>()
const viewStates = new WeakMap<EditorPart, Map<string, ViewState>>()

export function attachEditor(part: EditorPart, editor: CodeEditor | null): void {
  if (editor) instances.set(toRaw(part), editor)
  else instances.delete(toRaw(part))
}

export const editorAt = (state: EditorState, index = state.current): CodeEditor | undefined => {
  const part = state.views[index]
  return part ? instances.get(toRaw(part)) : undefined
}

export function rememberView(part: EditorPart, doc: EditorDoc, state: ViewState | null): void {
  const raw = toRaw(part)
  if (!viewStates.has(raw)) viewStates.set(raw, new Map())
  if (state) viewStates.get(raw)?.set(doc.id, state)
}

export const viewStateOf = (part: EditorPart, doc: EditorDoc): ViewState | undefined =>
  viewStates.get(toRaw(part))?.get(doc.id)

export const eolSequence = (monaco: MonacoApi, eol: LineEnding) =>
  eol === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF

/** shows a file in a view (by default the focused one), the editor panel and its tab */
export function showFile(session: ServerSession, doc: EditorDoc, index = editorOf(session).current): void {
  const state = editorOf(session)
  const part = state.views[index]
  if (!part) return
  part.file = doc
  state.current = index
  openPanel(session, 'editor')
  showSession(session)
  // a terminal log leaves the keyboard to the terminal
  if (!doc.log) void nextTick(() => editorAt(state, index)?.focus())
}

export function focusView(state: EditorState, index: number): void {
  state.current = index
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

async function createDoc(session: ServerSession, pane: Pane, path: string): Promise<EditorDoc | null> {
  const loading = setTimeout(() => toast(t('editor.loading'), false, 8000), 300)
  const id = await connectionId(pane.connection)
  const [monaco, read] = await Promise.all([loadMonaco(), api.invoke('editor:read', id, path)]).finally(() =>
    clearTimeout(loading),
  )
  if ('error' in read) {
    if (read.error === 'directory') throw new Error(read.error)
    toast(t('editor.' + read.error, { size: sizeOf('size' in read ? read.size : 0) }))
    await editWith(pane, path)
    return null
  }
  const name = nameOf(path)
  const language = languageFor(name, monaco.languages.getLanguages())
  const uri = monaco.Uri.from({ scheme: 'cyberdog', path: `/${crypto.randomUUID()}${path}` })
  const model = markRaw(monaco.editor.createModel(read.text, language, uri))
  const eol: LineEnding = read.eol === 'crlf' ? 'CRLF' : 'LF'
  model.setEOL(eolSequence(monaco, eol))
  const version = model.getAlternativeVersionId()
  return {
    id: crypto.randomUUID(),
    pane,
    path,
    name,
    model,
    eol,
    language,
    encoding: read.encoding,
    mixedEol: read.mixedEol,
    mixedOk: false,
    mtime: read.mtime,
    saved: version,
    version,
    diskText: read.text,
    previousText: null,
    config: isShell(session.server) ? newConfig(path) : null,
    log: null,
    diff: null,
  }
}

/** opens a file of the pane in its tab's editor (or shows it when it is already open) */
export async function openInEditor(pane: Pane, path: string): Promise<void> {
  const session = sessionOfPane(pane)
  if (!session) return
  const state = editorOf(session)
  const open = state.files.find(doc => toRaw(doc.pane) === toRaw(pane) && doc.path === path)
  if (open) return showFile(session, open)
  try {
    const created = await createDoc(session, pane, path)
    if (!created) return
    state.files.push(created)
    const doc = state.files.at(-1) as EditorDoc
    doc.model.onDidChangeContent(() => (doc.version = doc.model.getAlternativeVersionId()))
    showFile(session, doc)
  } catch (error) {
    toastError(error)
  }
}

/** Ctrl+Tab in the editor: the next (or previous) open file */
export function cycleFile(session: ServerSession, step: number): void {
  const state = editorOf(session)
  const doc = activeDoc(state)
  const count = state.files.length
  const next = state.files[(state.files.findIndex(open => open === doc) + step + count) % count]
  if (next) showFile(session, next)
}

/** two views side by side: the same file on both, as in VS Code; a tab click changes the focused side */
export function toggleSplit(session: ServerSession): void {
  const state = editorOf(session)
  if (state.views.length > 1) {
    state.views.splice(1)
    state.current = 0
    return
  }
  const doc = activeDoc(state)
  if (!doc) return
  state.views.push({ file: null })
  showFile(session, doc, 1)
}

/** the tab closes: the files are let go */
export function releaseEditor(session: ServerSession): void {
  for (const doc of editorOf(session).files) disposeDoc(doc)
  editorOf(session).files.splice(0)
}

/** a file of the editor is let go (a log is no longer followed) */
export function disposeDoc(doc: EditorDoc): void {
  if (doc.log) api.invoke('termlog:unwatch', doc.log.file).catch(() => {})
  doc.diff?.original.dispose()
  // a comparison with an open file shows that file's text: it stays
  if (!doc.diff?.live) doc.model.dispose()
}

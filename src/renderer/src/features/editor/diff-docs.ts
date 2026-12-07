// Comparisons in the editor: two texts side by side, the differences highlighted (Monaco's diff editor).
// - two files: two selected in a pane, one in each pane of the tab, or the same path on another open server;
// - an open file and what it was: its unsaved changes (the text on the server against the one being edited, which
//   stays editable and is saved with the file), or its last save (the text before against the one saved).
import { languageFor } from '@shared/editor/languages'
import { markRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import type { MenuEntry } from '../../ui/menu/menu'
import { toastError } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { sizeOf } from '../explorer/file-format'
import { fullPath, selectedEntries, type Pane } from '../explorer/pane'
import type { FileEntry } from '@shared/files/types'
import { sessionOfPane, sessions } from '../server-tab/open-server'
import type { ServerSession } from '../server-tab/server-session'
import { editorOf, eolSequence, showFile, type EditorDoc } from './editor-store'
import { loadMonaco, type MonacoApi, type TextModel } from './monaco'

/** a file to compare: where it is and how it is named in the tab */
export interface DiffSide {
  pane: Pane
  path: string
  /** its server (or this computer) */
  place: string
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

const placeOf = (pane: Pane): string =>
  pane.local ? t('diff.this_computer') : pane.server.name || pane.server.host || ''

export const sideOf = (pane: Pane, path: string): DiffSide => ({ pane, path, place: placeOf(pane) })

async function readText(side: DiffSide): Promise<string> {
  const read = await api.invoke('editor:read', await connectionId(side.pane.connection), side.path)
  if (!('error' in read)) return read.text
  throw new Error(t('editor.' + read.error, { size: sizeOf('size' in read ? read.size : 0) }))
}

function model(monaco: MonacoApi, text: string, name: string): TextModel {
  const uri = monaco.Uri.from({ scheme: 'cyberdog', path: `/${crypto.randomUUID()}/${name}` })
  const created = markRaw(monaco.editor.createModel(text, languageFor(name, monaco.languages.getLanguages()), uri))
  created.setEOL(eolSequence(monaco, 'LF'))
  return created
}

/** the tab of a comparison: the file names, and where each one is when they differ */
export function diffTitle(left: DiffSide, right: DiffSide): { name: string; path: string } {
  const [a, b] = [nameOf(left.path), nameOf(right.path)]
  const name = a === b && left.place !== right.place ? `${a} (${left.place} ↔ ${right.place})` : `${a} ↔ ${b}`
  return { name, path: `${left.place}: ${left.path} ↔ ${right.place}: ${right.path}` }
}

function addDiff(session: ServerSession, doc: Omit<EditorDoc, 'id' | 'eol' | 'encoding' | 'mtime'>): void {
  const state = editorOf(session)
  state.files.push({ ...doc, id: crypto.randomUUID(), eol: 'LF', encoding: 'utf8', mtime: 0 })
  showFile(session, state.files.at(-1) as EditorDoc)
}

const common = { mixedEol: false, mixedOk: false, diskText: '', previousText: null, config: null, log: null }

/** two files side by side (read-only) */
export async function compareFiles(session: ServerSession, left: DiffSide, right: DiffSide): Promise<void> {
  try {
    const [monaco, before, after] = await Promise.all([loadMonaco(), readText(left), readText(right)])
    const { name, path } = diffTitle(left, right)
    const modified = model(monaco, after, nameOf(right.path))
    const original = model(monaco, before, nameOf(left.path))
    const version = modified.getAlternativeVersionId()
    addDiff(session, {
      ...{ ...common, pane: right.pane, path, name, model: modified, language: modified.getLanguageId() },
      ...{ saved: version, version, diff: { original, live: null } },
    })
  } catch (error) {
    toastError(error)
  }
}

export type ChangesKind = 'unsaved' | 'saved'

/** an open file and what it was: its unsaved changes, or its last save */
export async function compareChanges(session: ServerSession, doc: EditorDoc, kind: ChangesKind): Promise<void> {
  const state = editorOf(session)
  const open = state.files.find(other => other.diff?.live === doc && other.path === `${kind}:${doc.path}`)
  if (open) return showFile(session, open)
  const monaco = await loadMonaco()
  const before = kind === 'unsaved' ? doc.diskText : (doc.previousText ?? '')
  const original = model(monaco, before, doc.name)
  // the last save: its text (read-only); the unsaved changes: the file being edited itself
  const modified = kind === 'unsaved' ? doc.model : model(monaco, doc.diskText, doc.name)
  const version = modified.getAlternativeVersionId()
  addDiff(session, {
    ...{ ...common, pane: doc.pane, path: `${kind}:${doc.path}`, model: modified, language: doc.language },
    ...{ name: `${doc.name} (${t('diff.' + kind)})`, saved: version, version },
    diff: { original, live: kind === 'unsaved' ? doc : null },
  })
}

/** the open servers other than this tab's (the same path there) */
const otherSessions = (session: ServerSession): ServerSession[] =>
  [...sessions.values()].filter(other => other !== session && !other.closed && other.panes.length)

/** "Same file on…": the same path on each other open server */
export function samePathItems(session: ServerSession, side: DiffSide): MenuEntry[] {
  return otherSessions(session).map(other => ({
    label: other.server.name || other.server.host,
    icon: 'server',
    run: () => void compareFiles(session, side, sideOf(other.panes[0] as Pane, side.path)),
  }))
}

const fileOnly = (entries: FileEntry[]): FileEntry[] | null => (entries.some(entry => entry.isDir) ? null : entries)

/** the file selected in each other pane of the tab (split view, or this computer), against `side` */
function otherPaneItems(session: ServerSession, pane: Pane, side: DiffSide): MenuEntry[] {
  const items: MenuEntry[] = []
  for (const other of session.panes.filter(candidate => candidate !== pane)) {
    const chosen = fileOnly(selectedEntries(other))
    const entry = chosen?.length === 1 ? chosen[0] : undefined
    if (!entry) continue
    const left = sideOf(other, fullPath(other, entry))
    items.push({
      label: t('diff.compare_with', { name: entry.name }),
      icon: 'diff',
      run: () => void compareFiles(session, left, side),
    })
  }
  return items
}

/** the comparisons of the explorer's menu for the selection of a pane */
export function compareItems(pane: Pane, selection: FileEntry[]): MenuEntry[] {
  const session = sessionOfPane(pane)
  const files = fileOnly(selection)
  if (!session || !files) return []
  const [first, second] = files.map(entry => sideOf(pane, fullPath(pane, entry)))
  if (files.length === 2 && first && second)
    return [{ label: t('diff.compare_two'), icon: 'diff', run: () => void compareFiles(session, first, second) }]
  if (files.length !== 1 || !first) return []
  const items = otherPaneItems(session, pane, first)
  const same = samePathItems(session, first)
  if (same.length) items.push({ label: t('diff.compare_same'), icon: 'diff', children: () => same })
  return items
}

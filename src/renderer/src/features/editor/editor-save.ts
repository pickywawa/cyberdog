// Saving a file of the editor back to its server (in its own encoding), reloading it, closing it. A file changed on
// the server since it was opened is not overwritten without asking.
import { t } from '../../i18n'
import { api } from '../../services/api'
import { askChoice } from '../../ui/dialogs/ask'
import { toast, toastError } from '../../ui/toast'
import { sizeOf } from '../explorer/file-format'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { dirtyFiles, disposeDoc, editorOf, eolSequence, isDirty, type EditorDoc, type LineEnding } from './editor-store'
import { loadMonaco } from './monaco'

/** a file with several line endings is written with a single kind: asked once */
async function mixedEolAccepted(doc: EditorDoc): Promise<boolean> {
  if (!doc.mixedEol || doc.mixedOk) return true
  const message = t('editor.mixed_eol_save', { eol: doc.eol })
  doc.mixedOk = (await askChoice(t('editor.mixed_eol'), message, [t('editor.save'), t('btn.cancel')])) === 0
  return doc.mixedOk
}

/** changed on the server meanwhile: overwrite it, take the server's version, or leave it */
async function changedOnServer(doc: EditorDoc): Promise<boolean> {
  const buttons = [t('editor.overwrite'), t('editor.reload'), t('btn.cancel')]
  const choice = await askChoice(t('editor.changed_title'), t('editor.changed', { name: doc.name }), buttons, {
    danger: 0,
  })
  if (choice === 0) return saveFile(doc, true)
  if (choice === 1) await reloadFile(doc)
  return false
}

export async function saveFile(doc: EditorDoc, force = false): Promise<boolean> {
  // a terminal log is only read; a comparison saves the open file it shows
  if (doc.log) return true
  if (doc.diff) return doc.diff.live ? saveFile(doc.diff.live, force) : true
  if (!force && !(await mixedEolAccepted(doc))) return false
  const monaco = await loadMonaco()
  const version = doc.model.getAlternativeVersionId()
  const text = doc.model.getValue(monaco.editor.EndOfLinePreference.TextDefined)
  try {
    const id = await connectionId(doc.pane.connection)
    const written = await api.invoke('editor:write', id, doc.path, text, doc.encoding, doc.mtime, force)
    if ('conflict' in written) return changedOnServer(doc)
    Object.assign(doc, { mtime: written.mtime, saved: version, mixedEol: false })
    Object.assign(doc, { previousText: doc.diskText, diskText: text })
    toast(t('editor.saved', { name: doc.name }))
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

/** the version on the server replaces the one in the editor */
export async function reloadFile(doc: EditorDoc): Promise<void> {
  try {
    const id = await connectionId(doc.pane.connection)
    const [monaco, read] = await Promise.all([loadMonaco(), api.invoke('editor:read', id, doc.path)])
    if ('error' in read) throw new Error(t('editor.' + read.error, { size: sizeOf('size' in read ? read.size : 0) }))
    const eol: LineEnding = read.eol === 'crlf' ? 'CRLF' : 'LF'
    doc.model.setValue(read.text)
    doc.model.setEOL(eolSequence(monaco, eol))
    const version = doc.model.getAlternativeVersionId()
    Object.assign(doc, { eol, encoding: read.encoding, mixedEol: read.mixedEol, mixedOk: false, mtime: read.mtime })
    Object.assign(doc, { saved: version, version, diskText: read.text, previousText: null })
  } catch (error) {
    toastError(error)
  }
}

/** LF ⇄ CRLF for the whole file (written on the next save) */
export async function toggleEol(doc: EditorDoc): Promise<void> {
  if (doc.log || doc.diff) return
  const monaco = await loadMonaco()
  doc.eol = doc.eol === 'CRLF' ? 'LF' : 'CRLF'
  doc.model.pushEOL(eolSequence(monaco, doc.eol))
}

export async function setLanguage(doc: EditorDoc, language: string): Promise<void> {
  const monaco = await loadMonaco()
  monaco.editor.setModelLanguage(doc.model, language)
  doc.language = language
}

async function confirmDiscard(doc: EditorDoc): Promise<boolean> {
  const buttons = [t('editor.save'), t('editor.discard'), t('btn.cancel')]
  const choice = await askChoice(t('editor.unsaved_title'), t('editor.unsaved', { name: doc.name }), buttons, {
    danger: 1,
  })
  if (choice === 0) return saveFile(doc)
  return choice === 1
}

/** closes a file (asking about its unsaved changes); the next one takes its place */
export async function closeFile(session: ServerSession, doc: EditorDoc): Promise<void> {
  const state = editorOf(session)
  if (!state.files.includes(doc)) return
  if (isDirty(doc) && !(await confirmDiscard(doc))) return
  // the comparisons that show this file close with it
  for (const other of state.files.filter(open => open.diff?.live === doc)) await closeFile(session, other)
  const index = state.files.indexOf(doc)
  state.files.splice(index, 1)
  const next = state.files[Math.min(index, state.files.length - 1)] ?? null
  state.views.forEach(part => part.file === doc && (part.file = next))
  if (!state.files.length) state.views.splice(1)
  state.current = Math.min(state.current, state.views.length - 1)
  disposeDoc(doc)
}

/** before the tab closes: its unsaved files are given up only once confirmed */
export async function mayCloseSession(session: ServerSession): Promise<boolean> {
  const dirty = dirtyFiles(session)
  if (!dirty.length) return true
  const buttons = [t('btn.cancel'), t('editor.discard')]
  const message = t('editor.unsaved_tab', { n: dirty.length })
  return (await askChoice(t('editor.unsaved_title'), message, buttons, { danger: 1 })) === 1
}

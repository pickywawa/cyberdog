// Terminal logs in the editor: a file of this computer, read-only, that follows what is written to it. Each change
// adds what was written since the last read; a view that showed the end keeps showing it.
import { languageFor } from '@shared/editor/languages'
import { markRaw, toRaw } from 'vue'
import { api } from '../../services/api'
import { toastError } from '../../ui/toast'
import { sessions } from '../server-tab/open-server'
import type { ServerSession } from '../server-tab/server-session'
import { editorAt, editorOf, eolSequence, showFile, type EditorDoc } from './editor-store'
import { loadMonaco } from './monaco'

/** the logs being read, and those changed again meanwhile (read once more after) */
const reading = new WeakSet<EditorDoc>()
const again = new WeakSet<EditorDoc>()

const nameOf = (file: string): string => file.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1)

/** opens a terminal log in the editor of a server tab (or shows it when it is already open) */
export async function openLog(session: ServerSession, file: string): Promise<void> {
  const state = editorOf(session)
  const open = state.files.find(doc => doc.log?.file === file)
  if (open) return showFile(session, open)
  try {
    const [monaco, read] = await Promise.all([loadMonaco(), api.invoke('termlog:read', file, 0)])
    const name = nameOf(file)
    const uri = monaco.Uri.from({ scheme: 'cyberdog', path: `/${crypto.randomUUID()}/${name}` })
    const model = markRaw(monaco.editor.createModel(read.text, languageFor(name, monaco.languages.getLanguages()), uri))
    model.setEOL(eolSequence(monaco, 'LF'))
    const version = model.getAlternativeVersionId()
    state.files.push({
      ...{ id: crypto.randomUUID(), pane: session.panes[0] ?? session.active, path: file, name, model },
      ...{ eol: 'LF', language: model.getLanguageId(), encoding: 'utf8', mixedEol: false, mixedOk: false },
      ...{ mtime: 0, saved: version, version, diskText: '', previousText: null, config: null },
      log: { file, size: read.size },
      diff: null,
    })
    await api.invoke('termlog:watch', file)
    showFile(session, state.files.at(-1) as EditorDoc)
  } catch (error) {
    toastError(error)
  }
}

/** the views of the session that show the doc, and whether each one shows its last line */
function viewsOf(session: ServerSession, doc: EditorDoc) {
  const state = editorOf(session)
  return state.views.flatMap((part, index) => {
    const editor = toRaw(part.file) === toRaw(doc) ? editorAt(state, index) : undefined
    if (!editor) return []
    const last = editor.getVisibleRanges().at(-1)?.endLineNumber ?? 0
    return [{ editor, atEnd: last >= doc.model.getLineCount() - 1 }]
  })
}

async function follow(session: ServerSession, doc: EditorDoc): Promise<void> {
  const log = doc.log
  if (!log) return
  if (reading.has(doc)) return void again.add(doc)
  reading.add(doc)
  try {
    const read = await api.invoke('termlog:read', log.file, log.size)
    if (doc.model.isDisposed()) return
    const views = viewsOf(session, doc)
    if (read.reset) doc.model.setValue(read.text)
    else if (read.text) {
      const end = doc.model.getFullModelRange().getEndPosition()
      const range = { startLineNumber: end.lineNumber, startColumn: end.column, endLineNumber: end.lineNumber }
      doc.model.applyEdits([{ range: { ...range, endColumn: end.column }, text: read.text }])
    }
    log.size = read.size
    doc.saved = doc.version = doc.model.getAlternativeVersionId()
    for (const { editor, atEnd } of views) if (atEnd) editor.revealLine(doc.model.getLineCount())
  } catch {
    // the file is gone: the text already read stays
  } finally {
    reading.delete(doc)
    if (again.has(doc)) {
      again.delete(doc)
      void follow(session, doc)
    }
  }
}

/** a log changed on the disk: every editor that shows it reads what was added */
export function followLogs(): void {
  api.on('termlog:changed', file => {
    for (const session of sessions.values())
      for (const doc of editorOf(session).files) if (doc.log?.file === file) void follow(session, doc)
  })
}

// The built-in editor: files of the explorers open in a panel of their server tab (first in its bar while files are
// open). In the editor, ⌘W closes the file and Ctrl+Tab goes from file to file.
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import { addServerView } from '../server-views/views'
import { onSessionClosed, onSessionClosing } from '../server-tab/server-tab-parts'
import { activeSession, sessions } from '../server-tab/open-server'
import { onShortcut } from '../shortcuts/keyboard'
import { closeFile, mayCloseSession } from './editor-save'
import { activeDoc, cycleFile, dirtyFiles, editorOf, openInEditor, releaseEditor } from './editor-store'
import EditorPanel from './EditorPanel.vue'
import { compareItems } from './diff-docs'
import { followLogs } from './log-docs'

export { openLog } from './log-docs'

function editorKeys(): void {
  onShortcut(['closeTab', 'nextTab', 'prevTab'], hit => {
    const session = activeSession()
    if (!session || !document.activeElement?.closest('.editor-panel')) return false
    const doc = activeDoc(editorOf(session))
    if (hit.action !== 'closeTab') cycleFile(session, hit.action === 'nextTab' ? 1 : -1)
    else if (doc) void closeFile(session, doc)
    return true
  })
}

export function registerEditor(): void {
  addServerView({
    key: 'editor',
    icon: 'file-code',
    title: 'editor.title',
    panel: EditorPanel,
    wide: true,
    fixed: true,
    shown: session => editorOf(session).files.length > 0,
  })
  provideExplorerHooks({ openInEditor, compareItems })
  editorKeys()
  followLogs()
  onSessionClosing(mayCloseSession)
  onSessionClosed(releaseEditor)
  // unsaved files: the window asks before closing
  addEventListener('beforeunload', event => {
    if ([...sessions.values()].some(session => dirtyFiles(session).length)) event.preventDefault()
  })
}

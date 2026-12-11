// The keyboard in the explorer of the server tab shown: move and select, open, copy / cut / paste, rename, delete…
// and typing the start of a name selects the row ("con" → config/; one letter repeated goes to the next one).
import type { ShortcutMatch } from '../shortcuts/bindings'
import * as fileTools from '@shared/files/file-tools'
import { t } from '../../i18n'
import { toast } from '../../ui/toast'
import { copyFiles, duplicateFiles, pasteFiles } from '../explorer/file-clipboard'
import { joinPath } from '../explorer/file-format'
import { openFileInfo } from '../explorer/file-info'
import { copyText, deleteFiles, newItem, openEntry, renameItem } from '../explorer/file-operations'
import { fullPath, loadPane, refreshPane, selectedEntries, shownEntries, type Pane } from '../explorer/pane'
import { cursorOf, moveCursor, selectAll } from '../explorer/selection'
import { isShell } from '../servers/server-labels'
import { onOtherKey, onShortcut } from '../shortcuts/keyboard'
import { activeSession } from './open-server'
import { focusPane, type ServerSession } from './server-session'

/** the pane of the tab shown, unless the tab is still opening */
function activePane(): Pane | null {
  const session = activeSession()
  return session && !session.opening ? session.active : null
}

const FOLDER_ACTIONS: Record<string, (pane: Pane) => unknown> = {
  refresh: refreshPane,
  search: pane => isShell(pane.server) && (pane.boxes.search = true),
  path: pane => (pane.boxes.editingPath = true),
  selectAll,
  back: pane => {
    const previous = pane.history.pop()
    if (previous) return loadPane(pane, previous, { push: false, known: true })
  },
  parent: pane => pane.path && pane.path !== '/' && loadPane(pane, joinPath(pane.path, '..')),
  newFolder: pane => newItem(pane, 'dir'),
  newFile: pane => newItem(pane, 'file'),
  copy: pane => copyFiles(pane),
  cut: pane => copyFiles(pane, true),
  paste: pane => pasteFiles(pane),
  first: pane => moveCursor(pane, 0),
  last: pane => moveCursor(pane, shownEntries(pane).length - 1),
}

function moveBy(pane: Pane, hit: ShortcutMatch): void {
  const down = hit.action === 'down'
  const current = cursorOf(pane) ?? (down ? -1 : shownEntries(pane).length)
  moveCursor(pane, current + (down ? 1 : -1), hit.extend)
}

const SELECTION_ACTIONS: Record<string, (pane: Pane) => unknown> = {
  duplicate: pane => duplicateFiles(pane),
  info: pane => openFileInfo(pane, selectedEntries(pane)),
  open: pane => {
    const [one, other] = selectedEntries(pane)
    if (one && !other) return openEntry(pane, one)
  },
  copyPath: pane => {
    copyText(
      selectedEntries(pane)
        .map(entry => fullPath(pane, entry))
        .join('\n'),
    )
    toast(t('kb.copied'))
  },
  rename: pane => {
    const [one, other] = selectedEntries(pane)
    if (one && !other) return renameItem(pane, one)
  },
  delete: pane => deleteFiles(pane, selectedEntries(pane)),
}

/** Tab goes to the other pane; with a single pane it keeps its usual role */
function switchPane(session: ServerSession | undefined): boolean {
  const other = session?.panes.find(pane => pane !== session.active)
  if (!session || !other) return false
  focusPane(session, other)
  document.querySelector<HTMLElement>(`[data-pane="${other.id}"] .table`)?.focus({ preventScroll: true })
  return true
}

let typed = ''
let typedAt = 0
const TYPE_PAUSE = 900

function typeToSelect(event: KeyboardEvent): boolean {
  const pane = activePane()
  const typing = event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey
  const now = Date.now()
  const fresh = now - typedAt > TYPE_PAUSE
  if (!pane || !typing || (event.key === ' ' && (!typed || fresh)) || !shownEntries(pane).length) return false
  typed = fresh ? event.key : typed + event.key
  typedAt = now
  const names = shownEntries(pane).map(entry => entry.name)
  const index = fileTools.typeAhead(names, typed, cursorOf(pane))
  if (index >= 0) moveCursor(pane, index)
  return true
}

/** text selected outside the file lists (a log, a command output): ⌘C / ⌘X keep their usual role and copy it */
function textSelected(): boolean {
  const selection = getSelection()
  if (!selection || selection.isCollapsed || !selection.toString().trim()) return false
  const node = selection.anchorNode
  const element = node instanceof Element ? node : node?.parentElement
  return !element?.closest('.explorer .table')
}

export function installPaneShortcuts(): void {
  onShortcut(Object.keys(FOLDER_ACTIONS), hit => {
    const pane = activePane()
    if (!pane) return false
    if ((hit.action === 'copy' || hit.action === 'cut') && textSelected()) return false
    void FOLDER_ACTIONS[hit.action]?.(pane)
  })
  onShortcut(['down', 'up'], hit => {
    const pane = activePane()
    if (!pane) return false
    moveBy(pane, hit)
  })
  onShortcut(Object.keys(SELECTION_ACTIONS), hit => {
    const pane = activePane()
    if (!pane) return false
    if (pane.selection.size) void SELECTION_ACTIONS[hit.action]?.(pane)
  })
  onShortcut(['switchPane'], () => switchPane(activeSession()))
  onOtherKey((event, context) => {
    const inList = !!document.activeElement?.closest('.explorer .table')
    return inList && !context.elsewhere && !context.terminal && !context.editing && typeToSelect(event)
  })
}

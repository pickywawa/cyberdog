// Drag and drop. Inside Cyberdog a drag moves files on the same server (copies them with Alt) and copies them between
// servers, connection to connection. Dragging to the Finder / Explorer needs local copies: they are prepared once the
// button has been held for a moment, and the drag starts as a native one when they are ready; otherwise it stays
// inside the window and Cyberdog says to drag again.
import { ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { toast } from '../../ui/toast'
import { transferFiles } from './file-clipboard'
import { baseName, joinPath, parentOf } from './file-format'
import { upload } from './file-operations'
import type { Pane } from './pane'

interface Prepared {
  key: string
  files: string[] | null
  promise: Promise<unknown>
}

interface DragSource {
  pane: Pane
  connId: string
  paths: string[]
  files: string[] | null
  at: number
}

const DRAG_TYPE = 'application/x-cyberdog'
/** a drag that started more than two minutes ago is not Cyberdog's any more */
const DRAG_LIFETIME = 120000
const PREPARE_DELAY = 120

const prepared = new WeakMap<Pane, Prepared>()
const timers = new WeakMap<Pane, ReturnType<typeof setTimeout>>()
let source: DragSource | null = null

/** the folder (a row, "..", a folder of the path) files are dragged over: dropKey(pane, dir) */
export const dropTarget = ref('')
/** the pane files are dragged over (dropped in the folder it shows) */
export const dropPaneId = ref('')

export const dropKey = (pane: Pane, dir: string): string => pane.id + '\0' + dir

const draggedNames = (pane: Pane, name: string): string[] => (pane.selection.has(name) ? [...pane.selection] : [name])

function prepare(pane: Pane, name: string): Prepared {
  const names = draggedNames(pane, name)
  const key = pane.path + '\0' + names.join('\0')
  const existing = prepared.get(pane)
  if (existing?.key === key) return existing
  const prep: Prepared = { key, files: null, promise: Promise.resolve() }
  prep.promise = api
    .invoke(
      'drag:prepare',
      pane.connection.id ?? '',
      names.map(n => joinPath(pane.path, n)),
    )
    .then(files => (prep.files = files))
    // too big for the Finder: the drag stays inside Cyberdog
    .catch(() => prepared.delete(pane))
  prepared.set(pane, prep)
  return prep
}

/** the button is pressed on a row: local copies are prepared if it is held */
export function pressRow(pane: Pane, name: string): void {
  clearTimeout(timers.get(pane))
  timers.set(
    pane,
    setTimeout(() => prepare(pane, name), PREPARE_DELAY),
  )
}

export const releaseRow = (pane: Pane): void => clearTimeout(timers.get(pane))

const outsideWindow = (event: DragEvent): boolean =>
  event.clientX <= 0 || event.clientY <= 0 || event.clientX >= innerWidth || event.clientY >= innerHeight

export function startRowDrag(pane: Pane, name: string, event: DragEvent): void {
  releaseRow(pane)
  const prep = prepare(pane, name)
  const paths = draggedNames(pane, name).map(n => joinPath(pane.path, n))
  const dragged: DragSource = { pane, connId: pane.connection.id ?? '', paths, files: prep.files, at: Date.now() }
  source = dragged
  if (prep.files) {
    event.preventDefault()
    api.send('drag:start', prep.files)
    return
  }
  event.dataTransfer?.setData(DRAG_TYPE, '1')
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove'
  const target = event.target as HTMLElement
  const ended = (end: DragEvent) => {
    if (end.dataTransfer?.dropEffect !== 'none' || !outsideWindow(end)) return
    void prep.promise.then(() => {
      dragged.files = prep.files
      toast(prep.files ? t('t.drag_again') : t('err.drag_too_big', { size: '300 MB' }), !prep.files)
    })
  }
  target.addEventListener('dragend', ended, { once: true })
}

export const acceptsDrop = (event: DragEvent): boolean =>
  !!event.dataTransfer && (event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(DRAG_TYPE))

const recent = (drag: DragSource | null): drag is DragSource => !!drag && Date.now() - drag.at < DRAG_LIFETIME

/** dropping files back where they come from does nothing: no highlight */
export const draggedFrom = (pane: Pane): boolean => recent(source) && source.pane === pane

/** a folder does not receive itself */
export const isDragged = (path: string): boolean => recent(source) && source.paths.includes(path)

function isInternal(event: DragEvent, paths: string[]): boolean {
  if (!recent(source)) return false
  if (event.dataTransfer?.types.includes(DRAG_TYPE)) return true
  const files = source.files
  return paths.length > 0 && !!files && paths.every(path => files.includes(path))
}

/** a drag that ends on the wrong folder must not move server files silently (issue #6) */
async function confirmMove(paths: string[], dir: string): Promise<boolean> {
  const [first] = paths
  const message =
    paths.length === 1 && first
      ? t('dlg.confirm_move_one', { name: baseName(first), dir })
      : t('dlg.confirm_move_many', { n: paths.length, dir })
  return confirmChoice(t('ctx.move_to'), message, t('btn.move'), t('btn.cancel'))
}

async function dropInternal(pane: Pane, drag: DragSource, dir: string, copy: boolean): Promise<void> {
  const sameServer = drag.pane.server.id === pane.server.id
  const mode = sameServer && !copy ? 'move' : 'copy'
  if (mode === 'move') {
    if (drag.paths.every(path => parentOf(path) === dir || path === dir)) return
    if (!(await confirmMove(drag.paths, dir))) return
  }
  await transferFiles(pane, drag, dir, mode)
}

/** files dropped on a folder of a pane: Cyberdog's own (moved or copied) or files of this computer (uploaded) */
export async function dropFiles(pane: Pane, event: DragEvent, dir: string): Promise<void> {
  event.preventDefault()
  event.stopPropagation()
  dropTarget.value = ''
  dropPaneId.value = ''
  if (!dir) return
  const paths = [...(event.dataTransfer?.files ?? [])].map(file => api.pathOf(file))
  const drag = source
  if (recent(drag) && isInternal(event, paths)) {
    source = null
    return dropInternal(pane, drag, dir, event.altKey)
  }
  if (paths.length) await upload(pane, paths, dir)
}

/** a folder row, "..", or a folder of the path, receives files dragged over it */
export function dragOverFolder(pane: Pane, event: DragEvent, dir: string): void {
  if (!acceptsDrop(event) || isDragged(dir)) return
  event.preventDefault()
  event.stopPropagation()
  dropPaneId.value = ''
  dropTarget.value = dropKey(pane, dir)
}

export function leaveFolder(pane: Pane, dir: string): void {
  if (dropTarget.value === dropKey(pane, dir)) dropTarget.value = ''
}

/** files dragged over the list itself go to the folder shown */
export function dragOverPane(pane: Pane, event: DragEvent): void {
  if (!acceptsDrop(event)) return
  event.preventDefault()
  dropTarget.value = ''
  dropPaneId.value = draggedFrom(pane) ? '' : pane.id
}

export function leavePane(pane: Pane, event: DragEvent): void {
  const element = event.currentTarget as HTMLElement
  if (!element.contains(event.relatedTarget as Node | null) && dropPaneId.value === pane.id) dropPaneId.value = ''
}

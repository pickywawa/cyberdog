// An explorer pane: a folder of a connection, with its history, selection, sort and the boxes open on it. A server tab
// has one pane, or two side by side (the second may be this computer: the local pane).
import type { FileEntry } from '@shared/files/types'
import type { PublicServer } from '@shared/servers/types'
import { computed, markRaw, reactive, type ComputedRef } from 'vue'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { toast, toastError } from '../../ui/toast'
import { connectionId, type FileConnection } from './connection'
import { filtered } from './file-filter'
import { baseName, joinPath, parentOf, sortEntries, type ColumnKey, type SortOrder } from './file-format'

/** a saved server, or this computer in the local pane */
export type PaneServer = Pick<PublicServer, 'id' | 'name'> & Partial<PublicServer>

export interface Pane {
  id: string
  server: PaneServer
  connection: FileConnection
  /** this computer, next to the server */
  local: boolean
  /** the first pane of the tab: its folder is remembered for the next time */
  main: boolean
  path: string
  /** the folder being opened (remembered while it loads) */
  wantedPath: string | null
  history: string[]
  entries: FileEntry[]
  selection: Set<string>
  /** the row a Shift+click (or Shift+arrow) extends from */
  anchor: number | null
  /** the row moved to with the keyboard */
  cursor: number | null
  sort: SortOrder
  loading: boolean
  error: string
  /** the name to select once the folder is listed */
  pendingSelect: string | null
  boxes: { search: boolean; filter: boolean; paths: boolean; editingPath: boolean }
}

export interface PaneOptions {
  server: PaneServer
  connection: FileConnection
  local?: boolean
  main?: boolean
  sort?: SortOrder
}

/** every pane of every tab (refresh a folder wherever it is shown) */
export const allPanes = new Set<Pane>()

/** called when a pane lists a folder (the last folder of a server, the session) */
const loadedListeners = new Set<(pane: Pane) => void>()
export const onFolderLoaded = (listener: (pane: Pane) => void): void => void loadedListeners.add(listener)

export function createPane(options: PaneOptions): Pane {
  const pane = reactive<Pane>({
    id: crypto.randomUUID(),
    server: options.server,
    connection: options.connection,
    local: !!options.local,
    main: !!options.main,
    path: '',
    wantedPath: null,
    history: [],
    entries: [],
    selection: new Set(),
    anchor: null,
    cursor: null,
    sort: { ...(options.sort ?? { key: 'name', dir: 1 }) },
    loading: false,
    error: '',
    pendingSelect: null,
    boxes: { search: false, filter: false, paths: false, editingPath: false },
  }) as Pane
  allPanes.add(pane)
  return pane
}

export const disposePane = (pane: Pane): void => void allPanes.delete(pane)

const views = new WeakMap<Pane, ComputedRef<FileEntry[]>>()

/** the rows shown: filtered, folders first, sorted */
export function shownEntries(pane: Pane): FileEntry[] {
  let view = views.get(pane)
  if (!view) {
    view = computed(() => sortEntries(filtered(pane.entries), pane.sort))
    views.set(pane, view)
  }
  return view.value
}

export const selectedEntries = (pane: Pane): FileEntry[] =>
  shownEntries(pane).filter(entry => pane.selection.has(entry.name))

export const fullPath = (pane: Pane, entry: Pick<FileEntry, 'name'>): string => joinPath(pane.path, entry.name)

export interface LoadOptions {
  /** the folder left goes in the history (Back) */
  push?: boolean
  /** a folder Cyberdog listed already: the server skips resolving it */
  known?: boolean
}

function showListing(pane: Pane, listing: { path: string; entries: FileEntry[]; selected?: string }, push: boolean) {
  if (push && pane.path && pane.path !== listing.path) pane.history.push(pane.path)
  if (listing.selected) pane.pendingSelect = listing.selected
  // replaced as a whole, never changed in place: following every file of a big folder would be slow
  const entries = markRaw(listing.entries)
  Object.assign(pane, { path: listing.path, entries, anchor: null, cursor: null, error: '' })
  pane.selection = new Set()
  loadedListeners.forEach(listener => listener(pane))
}

/** Lists a folder (null: the home folder). An error is shown in the list the first time, as a message after. */
export async function loadPane(pane: Pane, path: string | null, { push = true, known = false }: LoadOptions = {}) {
  pane.loading = true
  pane.wantedPath = path
  try {
    const id = await connectionId(pane.connection)
    const listing = await api.invoke('sftp:list', id, path ?? pane.connection.home, known && path !== null)
    showListing(pane, listing, push)
  } catch (error) {
    pane.pendingSelect = null
    if (pane.path) toast(errorText(error), true)
    else pane.error = errorText(error)
  } finally {
    pane.loading = false
    pane.wantedPath = null
  }
}

export type PaneBox = keyof Pane['boxes']

export function setBox(pane: Pane, box: PaneBox, open: boolean): void {
  pane.boxes[box] = open
}

export const toggleBox = (pane: Pane, box: PaneBox): void => setBox(pane, box, !pane.boxes[box])

/** a click on a column header: sort by it, or reverse the order */
export function sortBy(pane: Pane, key: ColumnKey): void {
  const reverse = pane.sort.key === key && pane.sort.dir === 1
  pane.sort = { key, dir: reverse ? -1 : 1 }
}

/** the folder left last (Back) */
export function goBack(pane: Pane): Promise<void> | void {
  const previous = pane.history.pop()
  if (previous) return loadPane(pane, previous, { push: false, known: true })
}

/** the folder of a file, with the file selected */
export function revealPath(pane: Pane, path: string): Promise<void> {
  pane.pendingSelect = baseName(path)
  return loadPane(pane, parentOf(path))
}

export const refreshPane = (pane: Pane): Promise<void> =>
  loadPane(pane, pane.path || null, { push: false, known: !!pane.path })

/** Runs an operation on the connection of the pane, then lists the folder again; an error becomes a message. */
export async function runOnPane(pane: Pane, operation: (connId: string) => Promise<unknown>, refresh = true) {
  try {
    await operation(await connectionId(pane.connection))
    if (refresh) await refreshPane(pane)
  } catch (error) {
    toastError(error)
  }
}

/** Lists again the panes showing these folders (any server: a needless refresh is harmless). */
export function refreshFolders(dirs: string[]): void {
  for (const pane of allPanes) if (pane.path && dirs.includes(pane.path) && !pane.loading) void refreshPane(pane)
}

/** a file edited from Cyberdog was sent back: its folder is listed again so its size and date are current */
export function listenToChangedFiles(): void {
  api.on('sftp:changed', (connId, dir, name) => {
    for (const pane of allPanes) {
      if (pane.connection.id !== connId || pane.path !== dir || pane.loading) continue
      if (pane.selection.size === 1 && pane.selection.has(name)) pane.pendingSelect = name
      void loadPane(pane, dir, { push: false, known: true })
    }
  })
}

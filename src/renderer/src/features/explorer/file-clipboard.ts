// Cyberdog's own file clipboard: what was copied or cut, on which connection. Pasting copies (or moves) it into a
// folder of any pane, on any server or this computer, through the transfer queue.
import type { PasteMode } from '@shared/files/types'
import { shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { toast, toastError } from '../../ui/toast'
import { connectionId } from './connection'
import { baseName, joinPath, parentOf } from './file-format'
import { refreshFolders, selectedEntries, type Pane } from './pane'

export interface FileClipboard {
  mode: PasteMode
  connId: string
  dir: string
  names: string[]
}

export const fileClipboard = shallowRef<FileClipboard | null>(null)

/** a row waiting to be moved is dimmed */
export function isCut(pane: Pane, name: string): boolean {
  const clip = fileClipboard.value
  return (
    clip?.mode === 'move' && pane.connection.id === clip.connId && pane.path === clip.dir && clip.names.includes(name)
  )
}

export function copyFiles(pane: Pane, cut = false): void {
  const names = selectedEntries(pane).map(entry => entry.name)
  if (!names.length || !pane.connection.id || !pane.path) return
  fileClipboard.value = { mode: cut ? 'move' : 'copy', connId: pane.connection.id, dir: pane.path, names }
  toast(t(cut ? 't.clip_cut' : 't.clip_copied', { n: names.length }))
}

/** files of a connection */
export interface FileSource {
  connId: string
  paths: string[]
}

/** Copies or moves files of a connection into `dir` of the pane; true once done. */
export async function transferFiles(pane: Pane, { connId: from, paths }: FileSource, dir: string, mode: PasteMode) {
  const touched = [dir, ...new Set(paths.map(parentOf))]
  try {
    const result = await api.invoke('files:paste', from, paths, await connectionId(pane.connection), dir, mode)
    if (result?.ok) refreshFolders(touched)
    return !!result?.ok
  } catch (error) {
    toastError(error)
    refreshFolders(touched)
    return false
  }
}

export async function pasteFiles(pane: Pane, dir = pane.path): Promise<void> {
  const clip = fileClipboard.value
  if (!clip || !dir) return
  if (clip.mode === 'move') fileClipboard.value = null
  const paths = clip.names.map(name => joinPath(clip.dir, name))
  await transferFiles(pane, { connId: clip.connId, paths }, dir, clip.mode)
}

export function duplicateFiles(pane: Pane, names = selectedEntries(pane).map(entry => entry.name)): void {
  const id = pane.connection.id
  if (!names.length || !pane.path || !id) return
  void transferFiles(pane, { connId: id, paths: names.map(name => joinPath(pane.path, name)) }, pane.path, 'copy')
}

/** the name shown in "Paste into …" */
export const folderLabel = (dir: string): string => (dir === '/' ? '/' : baseName(dir))

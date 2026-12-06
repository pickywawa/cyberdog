// The permissions of a file: its owner and mode, and for a folder what it contains.
import type { FileEntry } from '@shared/files/types'
import { openDialog } from '../../ui/dialogs/dialogs'
import { fullPath, refreshPane, type Pane } from './pane'
import PermissionsDialog from './PermissionsDialog.vue'

export async function openPermissions(pane: Pane, entry: FileEntry, path = fullPath(pane, entry)): Promise<void> {
  const saved = await openDialog<boolean>(PermissionsDialog, { pane, entry, path })
  if (saved !== null) await refreshPane(pane)
}

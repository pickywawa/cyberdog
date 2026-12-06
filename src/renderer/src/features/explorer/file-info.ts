// "Get info" of a file or a selection: where, type, size and content (computed by the server), link, date, owner.
import type { FileEntry } from '@shared/files/types'
import { openDialog } from '../../ui/dialogs/dialogs'
import FileInfoDialog from './FileInfoDialog.vue'
import { openPermissions } from './permissions'
import type { Pane } from './pane'

export async function openFileInfo(pane: Pane, entries: FileEntry[]): Promise<void> {
  if (!entries.length) return
  const answer = await openDialog<'permissions'>(FileInfoDialog, { pane, entries })
  const [one] = entries
  if (answer === 'permissions' && one && entries.length === 1) openPermissions(pane, one)
}

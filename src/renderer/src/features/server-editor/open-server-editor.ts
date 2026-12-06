// Opens the server editor: a new server, a saved one, or a copy of one; resolves when it closes.
import type { PublicServer } from '@shared/servers/types'
import { openDialog } from '../../ui/dialogs/dialogs'
import type { EditorInput } from './editor-state'
import ServerEditorDialog from './ServerEditorDialog.vue'

export async function openServerEditor(
  server: PublicServer | null,
  { duplicate = false, seedTeamId = '' }: { duplicate?: boolean; seedTeamId?: string } = {},
): Promise<void> {
  const input: EditorInput = { server, duplicate, seedTeamId }
  let saving = false
  const guard = { set: (busy: boolean) => (saving = busy) }
  await openDialog(ServerEditorDialog, { input, guard }, { canClose: () => !saving })
}

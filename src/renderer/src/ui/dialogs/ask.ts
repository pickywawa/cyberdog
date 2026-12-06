// Short questions: a choice between buttons, a confirmation.
import ChoiceDialog from './ChoiceDialog.vue'
import { openDialog } from './dialogs'

/** The index of the button chosen, -1 when dismissed. Shown over any open dialog. */
export async function askChoice(
  title: string,
  message: string,
  buttons: string[],
  { danger = -1 } = {},
): Promise<number> {
  const index = await openDialog<number>(ChoiceDialog, { title, message, buttons, danger }, { overlay: true })
  return index ?? -1
}

/** Yes (the first button) or no. */
export const confirmChoice = async (title: string, message: string, ok: string, cancel: string): Promise<boolean> =>
  (await askChoice(title, message, [ok, cancel])) === 0

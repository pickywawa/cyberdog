// The history of the shared servers, in a dialog.
import { openDialog } from '../../ui/dialogs/dialogs'
import HistoryDialog, { type HistoryScope } from './HistoryDialog.vue'

export const showServerHistory = (scope: HistoryScope): void => void openDialog(HistoryDialog, { scope })

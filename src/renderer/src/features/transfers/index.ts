// The transfer queue in the status line of each pane, and the questions it asks when a file already exists.
import { provideExplorerHooks } from '../explorer/explorer-hooks'
import { listenToConflicts } from './conflicts'
import TransferWidget from './TransferWidget.vue'
import { listenToTransfers } from './transfers-store'

export function registerTransfers(): void {
  provideExplorerHooks({ statusWidget: TransferWidget })
  listenToTransfers()
  listenToConflicts()
}

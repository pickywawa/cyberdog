// What the explorer asks of the features ported around it (the code editor, synchronization, the server tab).
// They fill these hooks when the application starts, so the explorer does not depend on them.
import type { Component } from 'vue'
import type { FileEntry } from '@shared/files/types'
import type { PaneServer, Pane } from './pane'
import type { MenuEntry } from '../../ui/menu/menu'

export interface ExplorerHooks {
  /** opens a file in Cyberdog's editor; null when there is none: the file opens in its application */
  openInEditor: ((pane: Pane, path: string) => void) | null
  /** the synchronization items of a folder (panes: also those comparing the two panes) */
  syncItems(pane: Pane, dir: string, options?: { panes?: boolean }): MenuEntry[]
  /** the comparisons of the selected files (the code editor) */
  compareItems(pane: Pane, selection: FileEntry[]): MenuEntry[]
  /** open a folder of the pane's server in this computer's file manager, when it can mount it */
  systemItems(pane: Pane, dir: string): MenuEntry[]
  /** a new tab of the server at that folder */
  openTab(server: PaneServer, path: string): void
  /** the panel of the saved folders, beside the explorer; null while there is none */
  managePaths: ((pane: Pane) => void) | null
  /** shown in the status line of each pane (the transfers) */
  statusWidget: Component | null
  /** shown in the path bar of each pane, receiving the prop `pane` (the synchronized folder) */
  pathBadge: Component | null
}

export const explorerHooks: ExplorerHooks = {
  openInEditor: null,
  syncItems: () => [],
  compareItems: () => [],
  systemItems: () => [],
  openTab: () => {},
  managePaths: null,
  statusWidget: null,
  pathBadge: null,
}

export function provideExplorerHooks(hooks: Partial<ExplorerHooks>): void {
  Object.assign(explorerHooks, hooks)
}

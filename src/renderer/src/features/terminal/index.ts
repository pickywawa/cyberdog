// Terminals: under the explorers of an SSH server, and tabs of terminals of this computer (not in the Mac App Store
// edition, whose sandbox has no shell).
import { watch } from 'vue'
import { t } from '../../i18n'
import { toast } from '../../ui/toast'
import { addSidebarTool } from '../../layout/sidebar-tools'
import { autoTerminal } from '../actions/launch'
import { activeSession } from '../server-tab/open-server'
import { addServerTabPart, onSessionClosed, onSessionOpened } from '../server-tab/server-tab-parts'
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import { useSettings } from '../settings/settings-store'
import { onShortcut } from '../shortcuts/keyboard'
import { useTabs } from '../tabs/tabs-store'
import LocalTerminalTab from './LocalTerminalTab.vue'
import { copySelection } from './terminal-clipboard'
import { closeServerTerminals, openServerTerminal, toggleServerTerminal } from './server-terminals'
import ServerTerminal from './ServerTerminal.vue'
import {
  closeAllTerminals,
  createDock,
  findInTerminal,
  focusedPane,
  togglePalette,
  listenToTerminals,
  localTerminalAvailable,
  repaintTerminals,
  resizeScrollback,
} from './terminal-dock'

export { openServerTerminal, runInServerTerminal } from './server-terminals'
export { onTerminalStarted, type TerminalDock, type TerminalPane } from './terminal-dock'

export function openLocalTerminal(): void {
  if (!localTerminalAvailable.value) return toast(t('lterm.unavailable'), true)
  const dock = createDock(null)
  useTabs().add({
    kind: 'localterm',
    name: t('lterm.title'),
    icon: 'terminal',
    view: LocalTerminalTab,
    props: { dock },
    onClose: () => closeAllTerminals(dock),
  })
}

export function registerTerminal(): void {
  listenToTerminals()
  addServerTabPart('dock', ServerTerminal)
  onSessionOpened((session, options) => {
    if ((options.terminal || autoTerminal(session.server)) && isShell(session.server)) openServerTerminal(session)
  })
  onSessionClosed(closeServerTerminals)
  addServerView({
    key: 'term',
    icon: 'terminal',
    title: 'bar.terminal',
    shown: session => isShell(session.server),
    toggle: session => (session.terminalOpen ? closeServerTerminals(session) : openServerTerminal(session)),
    on: session => session.terminalOpen,
  })
  // ⌘F (Ctrl+Shift+F outside macOS) in a terminal: its search bar
  onShortcut(['termSearch'], () => {
    const pane = focusedPane()
    if (!pane) return false
    findInTerminal(pane)
  })
  // ⌘K (Ctrl+Shift+K outside macOS) in a terminal: its command palette
  onShortcut(['termPalette'], () => {
    const pane = focusedPane()
    if (!pane) return false
    togglePalette(pane)
  })
  // ⌘C (Ctrl+Shift+C outside macOS) in a terminal; its search bar and its palette keep the usual copy
  onShortcut(['termCopy'], () => {
    const pane = focusedPane()
    if (!pane?.term.element?.contains(document.activeElement)) return false
    void copySelection(pane)
  })
  onShortcut(['terminal'], () => {
    const session = activeSession()
    if (!session || !isShell(session.server)) return false
    toggleServerTerminal(session)
  })
  if (!__MAS__)
    addSidebarTool({
      icon: 'terminal',
      title: 'lterm.open',
      shown: () => localTerminalAvailable.value,
      run: openLocalTerminal,
    })
  // a terminal follows the theme (read from the page once it is applied)
  watch(
    () => useSettings().settings.theme,
    () => requestAnimationFrame(repaintTerminals),
  )
  watch(() => useSettings().settings.termScrollback, resizeScrollback)
}

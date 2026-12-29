// Copy and paste in a terminal: the keys (⌘C / ⌘V, Ctrl+Shift+C / Ctrl+Shift+V outside macOS) and the right click,
// which opens a menu or, when chosen in Settings › Terminal, copies the selection or pastes at once.
import { t } from '../../i18n'
import { isMac } from '../../services/api'
import { errorText } from '../../ui/errors'
import { hideMenu, openMenu, type MenuEntry } from '../../ui/menu/menu'
import { toast } from '../../ui/toast'
import { useSettings } from '../settings/settings-store'
import { label, terminalCombo } from '../shortcuts/bindings'
import { findInTerminal, type TerminalPane } from './terminal-dock'

const failed = (error: unknown): void => toast(errorText(error), true)
const hint = (action: string): string => label(terminalCombo(action, isMac), isMac)

export async function copySelection(pane: TerminalPane): Promise<void> {
  const text = pane.term.getSelection()
  if (text) await navigator.clipboard.writeText(text).catch(failed)
}

/** as typed: it goes to every pane while broadcasting, and a shell that supports it waits for Enter */
export async function pasteClipboard(pane: TerminalPane): Promise<void> {
  try {
    const text = await navigator.clipboard.readText()
    if (text && !pane.closed) pane.term.paste(text)
  } catch (error) {
    failed(error)
  }
}

function menuItems(pane: TerminalPane): MenuEntry[] {
  const { term } = pane
  const andFocus = (action: () => unknown) => () => {
    void action()
    term.focus()
  }
  return [
    {
      label: t('ctx.copy'),
      icon: 'copy',
      hint: hint('termCopy'),
      disabled: !term.hasSelection(),
      run: andFocus(() => copySelection(pane)),
    },
    {
      label: t('ctx.paste'),
      icon: 'clipboard',
      hint: hint('termPaste'),
      disabled: pane.closed,
      run: andFocus(() => pasteClipboard(pane)),
    },
    '-',
    { label: t('kb.select_all'), run: andFocus(() => term.selectAll()) },
    { label: t('term.search'), icon: 'search', hint: hint('termSearch'), run: () => findInTerminal(pane) },
  ]
}

/** a program that follows the mouse (tmux, vim, htop…) gets the clicks; Shift takes them back, as in other terminals */
const programHasMouse = (pane: TerminalPane, event: MouseEvent): boolean =>
  pane.term.modes.mouseTrackingMode !== 'none' && !event.shiftKey

/** the right click, before xterm sees it: on macOS xterm selects the word under the pointer, wanted only for the menu */
export function rightClick(pane: TerminalPane, event: MouseEvent): void {
  event.preventDefault()
  if (programHasMouse(pane, event)) return
  if (!useSettings().settings.termRightClickPaste) {
    // once xterm has selected the word
    return void setTimeout(() => openMenu(event.clientX, event.clientY, menuItems(pane)))
  }
  event.stopPropagation()
  if (!pane.term.hasSelection()) return void pasteClipboard(pane)
  // the selection goes away: the next right click pastes
  void copySelection(pane)
  pane.term.clearSelection()
}

/** macOS: Control-click is a right click; xterm would take it for a click, which drops the selection to copy */
export function keepSelection(pane: TerminalPane, event: MouseEvent): void {
  if (!isMac || event.button !== 0 || !event.ctrlKey || programHasMouse(pane, event)) return
  event.preventDefault()
  event.stopPropagation()
  // what the click would have done (its handlers do not see it)
  hideMenu()
  pane.term.focus()
}

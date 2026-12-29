// The keyboard shortcuts window: each action with the keys of this computer (⌘ on macOS, Ctrl elsewhere).
import * as shortcuts from './bindings'

/** [i18n key of the action, action of the shortcut table] in the order shown */
export const HELP_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['tb.refresh', 'refresh'],
  ['ex.search', 'search'],
  ['kb.path', 'path'],
  ['kb.open', 'open'],
  ['kb.parent', 'parent'],
  ['ex.back', 'back'],
  ['kb.move', 'down'],
  ['kb.select_all', 'selectAll'],
  ['kb.copy_path', 'copyPath'],
  ['ctx.copy', 'copy'],
  ['ctx.cut', 'cut'],
  ['ctx.paste', 'paste'],
  ['ctx.duplicate', 'duplicate'],
  ['ctx.info', 'info'],
  ['kb.switch_pane', 'switchPane'],
  ['kb.type_select', 'typeSelect'],
  ['ctx.rename', 'rename'],
  ['ctx.delete', 'delete'],
  ['tb.new_folder', 'newFolder'],
  ['tb.new_file', 'newFile'],
  ['bar.terminal', 'terminal'],
  ['kb.term_copy', 'termCopy'],
  ['kb.term_paste', 'termPaste'],
  ['term.search', 'termSearch'],
  ['palette.title', 'termPalette'],
  ['kb.next_tab', 'nextTab'],
  ['kb.prev_tab', 'prevTab'],
  ['kb.goto_tab', 'tab'],
  ['kb.close_tab', 'closeTab'],
  ['settings.title', 'settings'],
  ['kb.title', 'help'],
]

/** the keys of an action as this computer writes them; a few are described rather than listed */
export function keysOf(action: string, mac: boolean): string[] {
  const label = (combo: string) => shortcuts.label(combo, mac)
  const special: Record<string, () => string[]> = {
    tab: () => [label('Mod+1').replace(/1$/, '1…9')],
    down: () => ['↑ ↓', label('Shift+ArrowDown').replace('↓', '↑↓')],
    help: () => [label('Mod+/')],
    switchPane: () => ['Tab'],
    typeSelect: () => ['a…z'],
    termCopy: () => [label(shortcuts.terminalCombo('termCopy', mac))],
    termPaste: () => [label(shortcuts.terminalCombo('termPaste', mac))],
    termSearch: () => [label(shortcuts.terminalCombo('termSearch', mac))],
    termPalette: () => [label(shortcuts.terminalCombo('termPalette', mac))],
  }
  const combos = shortcuts.BINDINGS.find(([name]) => name === action)?.[1] ?? []
  return special[action]?.() ?? [...new Set(combos.map(label))]
}

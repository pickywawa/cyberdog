// The keyboard shortcuts (issue #1): which key does what, and where. "Mod" is ⌘ on macOS, Ctrl elsewhere. Pure: the
// keyboard handler (keyboard.ts) runs the actions, the help lists them.

/** 'files': the file explorer, outside a text field; 'terminal': a terminal; 'global': anywhere but a dialog */
export type ShortcutScope = 'files' | 'terminal' | 'global'

/**
 * [action, combos, scope]. A combo: keys joined by "+"; the last one is the e.key (case-insensitive) or, between
 * brackets, the e.code.
 */
export const BINDINGS: ReadonlyArray<readonly [string, readonly string[], ShortcutScope]> = [
  ['refresh', ['Mod+R', 'F5'], 'files'],
  ['selectAll', ['Mod+A'], 'files'],
  ['open', ['Enter', 'Mod+ArrowDown'], 'files'],
  ['parent', ['Mod+ArrowUp', 'Alt+ArrowUp'], 'files'],
  ['back', ['Mod+[BracketLeft]', 'Alt+ArrowLeft'], 'files'],
  ['rename', ['F2'], 'files'],
  ['delete', ['Delete', 'Mod+Backspace'], 'files'],
  ['newFolder', ['Mod+Shift+N'], 'files'],
  ['newFile', ['Mod+Alt+N'], 'files'],
  ['copyPath', ['Mod+Shift+C'], 'files'],
  ['copy', ['Mod+C'], 'files'],
  ['cut', ['Mod+X'], 'files'],
  ['paste', ['Mod+V'], 'files'],
  ['duplicate', ['Mod+D'], 'files'],
  ['info', ['Mod+I'], 'files'],
  ['switchPane', ['Tab', 'Shift+Tab'], 'files'],
  ['path', ['Mod+L'], 'files'],
  ['search', ['Mod+F'], 'files'],
  ['down', ['ArrowDown', 'Shift+ArrowDown'], 'files'],
  ['up', ['ArrowUp', 'Shift+ArrowUp'], 'files'],
  ['first', ['Home'], 'files'],
  ['last', ['End'], 'files'],
  ['terminal', ['Ctrl+[Backquote]'], 'global'],
  // in a terminal: [the keys on macOS, elsewhere] (Ctrl+C, Ctrl+F and Ctrl+K belong to the shell outside macOS)
  ['termCopy', ['Mod+C', 'Ctrl+Shift+C'], 'terminal'],
  // no handler: the page pastes by itself with these keys, xterm receives it
  ['termPaste', ['Mod+V', 'Ctrl+Shift+V'], 'terminal'],
  ['termSearch', ['Mod+F', 'Ctrl+Shift+F'], 'terminal'],
  ['termPalette', ['Mod+K', 'Ctrl+Shift+K'], 'terminal'],
  ['closeTab', ['Mod+W'], 'global'],
  ['nextTab', ['Ctrl+Tab', 'Mod+Shift+[BracketRight]'], 'global'],
  ['prevTab', ['Ctrl+Shift+Tab', 'Mod+Shift+[BracketLeft]'], 'global'],
  ['tab', ['Mod+1', 'Mod+2', 'Mod+3', 'Mod+4', 'Mod+5', 'Mod+6', 'Mod+7', 'Mod+8', 'Mod+9'], 'global'],
  ['help', ['Mod+/', 'Mod+Shift+/', 'Mod+[Slash]', 'Mod+Shift+[Slash]'], 'global'],
  ['settings', ['Mod+,'], 'global'],
]

/** in a terminal outside macOS, Ctrl belongs to the shell (Ctrl+W, Ctrl+R, Ctrl+A…): only these go through */
const TERMINAL_OTHER = new Set([
  ...['terminal', 'nextTab', 'prevTab'],
  ...['termCopy', 'termPaste', 'termSearch', 'termPalette'],
])

/** the combo of an action of the terminals on this computer: the first one on macOS, the second elsewhere */
export function terminalCombo(action: string, mac: boolean): string {
  const combos = BINDINGS.find(([name]) => name === action)?.[1] ?? []
  return combos[mac ? 0 : 1] ?? ''
}
/** the actions on the file list: ignored when the focus is elsewhere (a panel, the sidebar, a button…) */
const LIST_ONLY = new Set([
  ...['open', 'down', 'up', 'first', 'last', 'delete', 'rename'],
  ...['selectAll', 'copy', 'cut', 'paste', 'duplicate', 'info', 'switchPane'],
])

type Modifier = 'meta' | 'ctrl' | 'alt' | 'shift'

/** the key pressed: what KeyboardEvent says of it */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

function parse(combo: string, mac: boolean): { key: string; mods: Record<Modifier, boolean> } {
  const parts = combo.split('+')
  // "Mod+Shift++" does not exist here, but "Mod+/" does: the last part is the key
  const key = parts.pop() ?? ''
  const mods: Record<Modifier, boolean> = { meta: false, ctrl: false, alt: false, shift: false }
  const mod: Modifier = mac ? 'meta' : 'ctrl'
  for (const part of parts) mods[part === 'Mod' ? mod : (part.toLowerCase() as Modifier)] = true
  return { key, mods }
}

/** a letter or digit of the combo found by its place on the keyboard (e.code) */
function samePlace(event: KeyPress, key: string): boolean {
  // only when the key does not give a Latin letter (Cyrillic layout, ⌥ on macOS, digits on AZERTY…); otherwise ⌘Z
  // on AZERTY, whose code is KeyW, would be taken for ⌘W
  if (/^[a-z]$/i.test(event.key)) return false
  return /^[a-z0-9]$/i.test(key) && event.code === (/\d/.test(key) ? 'Digit' : 'Key') + key.toUpperCase()
}

function matches(event: KeyPress, combo: string, mac: boolean): boolean {
  const { key, mods } = parse(combo, mac)
  if (!!event.metaKey !== mods.meta || !!event.ctrlKey !== mods.ctrl || !!event.altKey !== mods.alt) return false
  if (!!event.shiftKey !== mods.shift) return false
  if (key.startsWith('[')) return event.code === key.slice(1, -1)
  return String(event.key).toLowerCase() === key.toLowerCase() || samePlace(event, key)
}

export interface ShortcutContext {
  mac?: boolean
  /** the focus is in a text field */
  editing?: boolean
  /** the focus is in a terminal */
  terminal?: boolean
  /** the focus is outside the file list */
  elsewhere?: boolean
}

export interface ShortcutMatch {
  action: string
  /** the tab number of Mod+1…9 */
  n?: number
  /** Shift+arrow: the selection grows */
  extend?: boolean
}

/** the combos of an action that apply here: the terminal search only in a terminal, with the keys of this computer */
function combosHere(
  combos: readonly string[],
  scope: ShortcutScope,
  where: Required<ShortcutContext>,
): readonly string[] {
  if (scope !== 'terminal') return combos
  const combo = combos[where.mac ? 0 : 1]
  return where.terminal && combo ? [combo] : []
}

/** whether an action may run where the focus is */
function allowed(action: string, scope: ShortcutScope, context: Required<ShortcutContext>): boolean {
  const { mac, editing, terminal, elsewhere } = context
  if (scope === 'files' && (editing || terminal)) return false
  if (elsewhere && LIST_ONLY.has(action)) return false
  if (terminal && !mac && !TERMINAL_OTHER.has(action)) return false
  // Ctrl+W in a text field outside macOS deletes a word
  return !(editing && !terminal && !mac && action === 'closeTab')
}

/** the action of a key, where the focus is; null for none */
export function match(event: KeyPress, context: ShortcutContext = {}): ShortcutMatch | null {
  const where = { mac: false, editing: false, terminal: false, elsewhere: false, ...context }
  for (const [action, combos, scope] of BINDINGS) {
    const combo = combosHere(combos, scope, where).find(candidate => matches(event, candidate, where.mac))
    if (!combo || !allowed(action, scope, where)) continue
    const hit: ShortcutMatch = { action }
    if (action === 'tab') hit.n = Number(combo.slice(-1))
    if ((action === 'down' || action === 'up') && event.shiftKey) hit.extend = true
    return hit
  }
  return null
}

const MAC_SYMBOLS: Record<Modifier, string> = { meta: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' }
const PC_NAMES: Record<Modifier, string> = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win' }
const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backspace: '⌫',
  Delete: 'Del',
  Enter: '↩',
  BracketLeft: '[',
  BracketRight: ']',
  Backquote: '`',
  Slash: '/',
  Tab: 'Tab',
  Home: 'Home',
  End: 'End',
}

/** how a combo reads in the help: ⌘⇧N on macOS, Ctrl+Shift+N elsewhere */
export function label(combo: string, mac: boolean): string {
  const { key, mods } = parse(combo, mac)
  const bare = key.startsWith('[') ? key.slice(1, -1) : key
  const name = KEY_NAMES[bare] ?? (bare.length === 1 ? bare.toUpperCase() : bare)
  const held = (['ctrl', 'alt', 'shift', 'meta'] as const).filter(mod => mods[mod])
  if (mac) return held.map(mod => MAC_SYMBOLS[mod]).join('') + (bare === 'Delete' ? '⌦' : name)
  return [...held.map(mod => PC_NAMES[mod]), name].join('+')
}

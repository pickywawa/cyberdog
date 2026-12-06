// Keyboard shortcuts (issue #1): the table of src/shared/shortcuts says which action a key is, in which context; each
// feature handles its own actions. "Mod" is ⌘ on macOS, Ctrl elsewhere.
import { api } from '../../services/api'
import * as shortcuts from './bindings'
import type { ShortcutContext, ShortcutMatch } from './bindings'
import { dialogStack } from '../../ui/dialogs/dialogs'
import { menuState } from '../../ui/menu/menu'

/** false: the shortcut does not apply here, the key keeps its usual role */
export type ShortcutHandler = (hit: ShortcutMatch, event: KeyboardEvent) => boolean | undefined

/** for the keys that are no shortcut (type to select); true when the key was used */
export type KeyHandler = (event: KeyboardEvent, context: ShortcutContext) => boolean

const handlers: Array<[ReadonlySet<string>, ShortcutHandler]> = []
const keyHandlers: KeyHandler[] = []

export const isMac = api.platform === 'darwin'

/** handles these actions; the handlers added last are asked first */
export function onShortcut(actions: string[], handler: ShortcutHandler): void {
  handlers.unshift([new Set(actions), handler])
}

export const onOtherKey = (handler: KeyHandler): void => void keyHandlers.push(handler)

/** Monaco's text input is not always a textarea: the code view counts as a text field (not the terminal) */
const isEditing = (element: Element | null): boolean =>
  !!element &&
  ((element instanceof HTMLElement && element.isContentEditable) ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) ||
    !!element.closest('.monaco-editor')) &&
  !element.closest('.term-body')

function contextOf(element: Element | null): ShortcutContext {
  return {
    mac: isMac,
    editing: isEditing(element),
    terminal: !!element?.closest('.term-body'),
    // a panel, a search or saved paths box has the focus: no moving in the list
    elsewhere: !!element && element !== document.body && !element.closest('.explorer .table'),
  }
}

function run(hit: ShortcutMatch, event: KeyboardEvent): boolean {
  for (const [actions, handler] of handlers) if (actions.has(hit.action) && handler(hit, event) !== false) return true
  return false
}

function keydown(event: KeyboardEvent): void {
  if (event.repeat && !/^Arrow/.test(event.key)) return
  if (dialogStack.length || menuState.open) return
  const context = contextOf(document.activeElement)
  const hit = shortcuts.match(event, context)
  // in the editor, ⌘/ comments the line
  if (hit?.action === 'help' && document.activeElement?.closest('.editor-panel')) return
  const used = hit ? run(hit, event) : keyHandlers.some(handler => handler(event, context))
  if (!used) return
  event.preventDefault()
  event.stopPropagation()
}

/** in the capture phase: before xterm, which would otherwise send the key to the shell */
export function installShortcuts(): void {
  addEventListener('keydown', keydown, true)
  // a click in a file list gives it the keyboard focus (otherwise the last button clicked keeps it)
  addEventListener(
    'mousedown',
    event => {
      const table = (event.target as Element | null)?.closest?.<HTMLElement>('.explorer .table')
      table?.focus({ preventScroll: true })
    },
    true,
  )
}

/** the keys of a combination as this computer writes them: ⌘⇧N on macOS, Ctrl+Shift+N elsewhere */
export const keyLabel = (combo: string): string => shortcuts.label(combo, isMac)

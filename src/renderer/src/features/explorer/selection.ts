// The selection of a pane, as in a file manager: a click selects a row, Cmd/Ctrl+click adds or removes it,
// Shift+click (or Shift+arrow) extends from the anchor; the arrows, Home and End move a cursor.
import type { Pane } from './pane'
import { shownEntries } from './pane'

export interface ClickModifiers {
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
}

const namesBetween = (pane: Pane, from: number, to: number): Set<string> => {
  const [first, last] = from < to ? [from, to] : [to, from]
  return new Set(
    shownEntries(pane)
      .slice(first, last + 1)
      .map(entry => entry.name),
  )
}

export function selectOnly(pane: Pane, index: number): void {
  const entry = shownEntries(pane)[index]
  if (!entry) return
  pane.selection = new Set([entry.name])
  pane.anchor = index
  pane.cursor = index
}

export function clickRow(pane: Pane, index: number, event: ClickModifiers): void {
  const entry = shownEntries(pane)[index]
  if (!entry) return
  if (event.shiftKey && pane.anchor !== null) {
    pane.selection = namesBetween(pane, pane.anchor, index)
  } else if (event.metaKey || event.ctrlKey) {
    if (!pane.selection.delete(entry.name)) pane.selection.add(entry.name)
    pane.anchor = index
  } else selectOnly(pane, index)
}

export function selectAll(pane: Pane): void {
  pane.selection = new Set(shownEntries(pane).map(entry => entry.name))
}

export function clearSelection(pane: Pane): void {
  pane.selection = new Set()
}

/** the row the keyboard is on: the cursor while selected, otherwise the anchor */
export function cursorOf(pane: Pane): number | null {
  const rows = shownEntries(pane)
  const cursor = pane.cursor
  if (cursor !== null && rows[cursor] && pane.selection.has(rows[cursor].name)) return cursor
  return pane.anchor !== null && rows[pane.anchor] ? pane.anchor : null
}

/** moves the keyboard cursor (Shift: the selection grows from the anchor); returns the row reached */
export function moveCursor(pane: Pane, to: number, extend = false): number | null {
  const count = shownEntries(pane).length
  if (!count) return null
  const index = Math.max(0, Math.min(count - 1, to))
  if (extend && pane.anchor !== null && shownEntries(pane)[pane.anchor]) {
    pane.selection = namesBetween(pane, pane.anchor, index)
    pane.cursor = index
  } else selectOnly(pane, index)
  return index
}

/** the selection never keeps rows the filter hides */
export function dropHiddenFromSelection(pane: Pane): void {
  if (!pane.selection.size) return
  const shown = new Set(shownEntries(pane).map(entry => entry.name))
  for (const name of pane.selection) if (!shown.has(name)) pane.selection.delete(name)
}

/** selects the name waiting to be selected (a search result, a file named in the path); returns its row */
export function applyPendingSelection(pane: Pane): number | null {
  const name = pane.pendingSelect
  if (!name) return null
  pane.pendingSelect = null
  const index = shownEntries(pane).findIndex(entry => entry.name === name)
  if (index < 0) return null
  selectOnly(pane, index)
  return index
}

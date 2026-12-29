// The rows of a long list that are worth rendering: those in view and some around them. A folder can hold tens of
// thousands of files, and rendering them all freezes the window (issue #10). Every row has the same height.

/** the height of a row, as in explorer.css (.row) */
export const ROW_HEIGHT = 28
/** rows rendered above and below the view, so that scrolling does not show a blank */
const AROUND = 20

/** what is seen of the list: `top` is how far its first row is above the top of the view (negative: below it) */
export interface View {
  top: number
  height: number
}

/** the rows to render: from `start` to `end` (excluded) */
export function rowWindow({ top, height }: View, count: number): { start: number; end: number } {
  const first = Math.floor(top / ROW_HEIGHT) - AROUND
  const last = Math.ceil((top + height) / ROW_HEIGHT) + AROUND
  // never past the end: a list that has just become shorter shows its last rows until the browser scrolls back
  const start = Math.max(0, Math.min(first, count - (last - first)))
  return { start, end: Math.min(count, start + last - first) }
}

/** how much to scroll to see a row: none when it is in view, otherwise up to the nearest edge or to the centre */
export function scrollToRow({ top, height }: View, index: number, block: 'nearest' | 'center'): number {
  const row = index * ROW_HEIGHT - top
  if (block === 'center') return row - (height - ROW_HEIGHT) / 2
  if (row < 0) return row
  return Math.max(0, row + ROW_HEIGHT - height)
}

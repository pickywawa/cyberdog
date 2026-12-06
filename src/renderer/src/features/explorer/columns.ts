// The widths of the explorer columns: shared by every explorer, remembered on this computer. The name column stays
// flexible until it is resized.
import { reactive } from 'vue'
import { COLUMNS, OWNERSHIP_COLUMNS, type ColumnKey } from './file-format'

const KEY = 'cyberdog.colWidths'
const DEFAULT_WIDTHS: Record<ColumnKey, number> = {
  name: 0,
  size: 80,
  mtime: 140,
  owner: 100,
  group: 100,
  mode: 100,
  type: 100,
  ext: 80,
}
const MIN_WIDTH = 48
const NAME_MIN = 120
const NAME_FLEX = 220

function stored(): Record<ColumnKey, number> {
  try {
    return { ...DEFAULT_WIDTHS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { ...DEFAULT_WIDTHS }
  }
}

const widths = reactive(stored())

const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(widths))
  } catch {
    // the widths are only kept for this session
  }
}

/** the columns of an explorer: no owner, group nor permissions for a storage without them */
export const shownColumns = (ownership: boolean) => COLUMNS.filter(([key]) => ownership || !OWNERSHIP_COLUMNS.has(key))

const widthOf = (key: ColumnKey): number => widths[key] || DEFAULT_WIDTHS[key]

/** the CSS variables of the grid of rows */
export function columnsStyle(ownership: boolean): Record<string, string> {
  const keys = shownColumns(ownership).map(([key]) => key)
  const flexible = (key: ColumnKey) => key === 'name' && !widths.name
  const template = keys.map(key => (flexible(key) ? `minmax(${NAME_FLEX}px, 3fr)` : widthOf(key) + 'px'))
  const minimum = keys.reduce((sum, key) => sum + (flexible(key) ? NAME_FLEX : widthOf(key)), 24)
  return { '--cols': template.join(' '), '--cols-min': minimum + 'px' }
}

export function resetColumn(key: ColumnKey): void {
  widths[key] = DEFAULT_WIDTHS[key]
  save()
}

/** dragging the grip at the end of a column header */
export function startColumnResize(key: ColumnKey, event: MouseEvent): void {
  if (event.button !== 0) return
  event.preventDefault()
  const grip = event.currentTarget as HTMLElement
  const cell = grip.parentElement
  if (!cell) return
  const startX = event.clientX
  const startWidth = cell.getBoundingClientRect().width
  const rtl = getComputedStyle(cell).direction === 'rtl' ? -1 : 1
  grip.classList.add('active')
  document.body.classList.add('resizing', 'resizing-x')
  const move = (e: MouseEvent) => {
    const min = key === 'name' ? NAME_MIN : MIN_WIDTH
    widths[key] = Math.round(Math.max(min, startWidth + (e.clientX - startX) * rtl))
  }
  const stop = () => {
    removeEventListener('mousemove', move)
    removeEventListener('mouseup', stop)
    grip.classList.remove('active')
    document.body.classList.remove('resizing', 'resizing-x')
    save()
  }
  addEventListener('mousemove', move)
  addEventListener('mouseup', stop)
}

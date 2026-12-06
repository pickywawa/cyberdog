// The context menu: one at a time, opened at a point of the window, closed by a click elsewhere or Escape.
import { reactive } from 'vue'

export interface MenuItem {
  label: string
  icon?: string
  /** two colors shown as a round swatch instead of the icon (themes) */
  swatch?: readonly [string, string]
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  /** a keyboard shortcut shown on the right */
  hint?: string
  run?: () => void
  /** a submenu, built when the pointer reaches it */
  children?: () => MenuEntry[] | Promise<MenuEntry[]>
}

/** '-' is a separator. */
export type MenuEntry = MenuItem | '-'

export const menuState = reactive({
  open: false,
  x: 0,
  y: 0,
  up: false,
  items: [] as MenuEntry[],
})

/** No separator at the ends nor two in a row (items come and go with the selection). */
export function tidy(entries: readonly MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = []
  for (const entry of entries) {
    if (entry === '-' && (!out.length || out.at(-1) === '-')) continue
    out.push(entry)
  }
  while (out.at(-1) === '-') out.pop()
  return out
}

/** Opens the menu at (x, y); `up` puts it above the point (buttons at the bottom of the window). */
export function openMenu(x: number, y: number, items: MenuEntry[], { up = false } = {}): void {
  Object.assign(menuState, { open: true, x, y, up, items: tidy(items) })
}

/** Opens the menu under (or above) an element. */
export function openMenuAt(element: Element, items: MenuEntry[], { up = false } = {}): void {
  const box = element.getBoundingClientRect()
  openMenu(box.left, up ? box.top - 4 : box.bottom + 4, items, { up })
}

export function hideMenu(): void {
  menuState.open = false
}

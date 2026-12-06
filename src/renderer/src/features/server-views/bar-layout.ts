// The bar of views can be customized (order, hidden views): one layout for every server, kept on this computer.
// A view missing from the saved order (added by an update) keeps its default place.
import { reactive } from 'vue'
import type { ServerSession } from '../server-tab/server-session'
import { isShownFor, serverViews, type ServerView } from './views'

interface BarLayout {
  order: string[]
  hidden: string[]
}

const LAYOUT_KEY = 'cyberdog.rbarLayout'
const EXPANDED_KEY = 'cyberdog.rbarExpanded'

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

function loadLayout(): BarLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null') as Partial<BarLayout> | null
    return { order: strings(saved?.order), hidden: strings(saved?.hidden) }
  } catch {
    return { order: [], hidden: [] }
  }
}

export const barLayout = reactive<BarLayout>(loadLayout())

export const barState = reactive({
  expanded: localStorage.getItem(EXPANDED_KEY) === 'true',
  /** customizing: every view shown with its grip and eye, a click shows or hides it */
  configuring: false,
})

const saveLayout = (): void =>
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({ order: barLayout.order, hidden: barLayout.hidden }))

/** the configurable views in the saved order: an unknown view goes right after the one before it by default */
export function orderedViews(): ServerView[] {
  const views = serverViews.value.filter(view => !view.fixed)
  const rank = new Map<string, number>()
  let last = -1
  for (const view of views) {
    const saved = barLayout.order.indexOf(view.key)
    last = saved >= 0 ? saved : last + 0.01
    rank.set(view.key, last)
  }
  return [...views].sort((a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0))
}

export const isHidden = (key: string): boolean => barLayout.hidden.includes(key)

/** the buttons of the bar of this tab */
export function barViews(session: ServerSession): ServerView[] {
  const fixed = serverViews.value.filter(view => view.fixed && isShownFor(view, session))
  const views = orderedViews().filter(view => isShownFor(view, session))
  return [...fixed, ...(barState.configuring ? views : views.filter(view => !isHidden(view.key)))]
}

/** a bar may show only some views (no shell): they take the places of the shown ones in the full order */
export function saveBarOrder(shown: string[]): void {
  const shownSet = new Set(shown)
  const next = [...shown]
  barLayout.order = orderedViews().map(view => (shownSet.has(view.key) ? (next.shift() ?? view.key) : view.key))
  saveLayout()
}

/** shows or hides a view, and tells whether it is now hidden */
export function toggleHidden(key: string): boolean {
  const hidden = !isHidden(key)
  barLayout.hidden = hidden ? [...barLayout.hidden, key] : barLayout.hidden.filter(k => k !== key)
  saveLayout()
  return hidden
}

export function resetBarLayout(): void {
  barLayout.order = []
  barLayout.hidden = []
  saveLayout()
}

export function toggleConfiguring(): void {
  barState.configuring = !barState.configuring
}

export function toggleExpanded(): void {
  barState.expanded = !barState.expanded
  localStorage.setItem(EXPANDED_KEY, String(barState.expanded))
}

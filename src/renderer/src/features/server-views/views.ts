// The views of a server tab, one button each in the bar at its right: a panel beside the explorers (health,
// processes, docker…) or something else to toggle (the terminal under the explorers). Every feature adds its own.
import { markRaw, shallowRef, type Component } from 'vue'
import type { ServerSession } from '../server-tab/server-session'

export interface ServerView {
  key: string
  icon: string
  /** i18n key of its name */
  title: string
  /** shown for the server of this tab (most views need a shell) */
  shown?(session: ServerSession): boolean
  /** a panel beside the explorers, receiving the props `session` and `active` (the tab is the one shown) */
  panel?: Component
  /** a wider panel, with a width of its own (editor, databases) */
  wide?: boolean
  /** instead of a panel: what its button does, and whether it is on */
  toggle?(session: ServerSession): void
  on?(session: ServerSession): boolean
  /** first in the bar and not configurable (the editor, while files are open in it) */
  fixed?: boolean
}

/** the default order of the bar; a view not listed here goes last */
const DEFAULT_ORDER = [
  'term',
  'dashboard',
  'processes',
  'services',
  'schedules',
  'logs',
  'docker',
  'kube',
  'databases',
  'certificates',
  'keys',
  'tunnels',
  'paths',
  'sync',
  'actions',
]

const rankOf = (key: string): number => {
  const rank = DEFAULT_ORDER.indexOf(key)
  return rank < 0 ? DEFAULT_ORDER.length : rank
}

/** every view, in the default order */
export const serverViews = shallowRef<ServerView[]>([])

export function addServerView(view: ServerView): void {
  const added = view.panel ? { ...view, panel: markRaw(view.panel) } : view
  serverViews.value = [...serverViews.value, added].sort((a, b) => rankOf(a.key) - rankOf(b.key))
}

export const viewOf = (key: string): ServerView | undefined => serverViews.value.find(view => view.key === key)

export const isShownFor = (view: ServerView, session: ServerSession): boolean => view.shown?.(session) ?? true

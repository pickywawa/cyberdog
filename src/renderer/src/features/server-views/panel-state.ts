// The panel open in each server tab (one at a time, or none).
import { shallowReactive } from 'vue'
import type { ServerSession } from '../server-tab/server-session'
import { isShownFor, viewOf, type ServerView } from './views'

const openPanels = shallowReactive(new Map<ServerSession, string>())

/** the view whose panel is open in this tab, if it is still one this server shows */
export function panelOf(session: ServerSession): ServerView | undefined {
  const key = openPanels.get(session)
  const view = key ? viewOf(key) : undefined
  return view?.panel && isShownFor(view, session) ? view : undefined
}

export const openPanel = (session: ServerSession, key: string): void => void openPanels.set(session, key)

export const closePanel = (session: ServerSession): void => void openPanels.delete(session)

export function togglePanel(session: ServerSession, key: string): void {
  if (panelOf(session)?.key === key) closePanel(session)
  else openPanel(session, key)
}

/** a view hidden from the bar is closed where it is open */
export function closePanelEverywhere(key: string): void {
  for (const [session, open] of [...openPanels]) if (open === key) openPanels.delete(session)
}

/** its button: a panel open, or what the view says (the terminal) */
export const isOn = (view: ServerView, session: ServerSession): boolean =>
  view.on ? view.on(session) : panelOf(session)?.key === view.key

export function runView(view: ServerView, session: ServerSession): void {
  if (view.toggle) view.toggle(session)
  else togglePanel(session, view.key)
}

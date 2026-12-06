// What the other features add to a server tab: the terminal under the explorers, the panels and the tool bar beside
// them, and what runs when a tab opens, is ready (its first folder listed) or closes.
import { markRaw, shallowReactive, type Component } from 'vue'
import type { OpenServerOptions } from '../servers/server-hooks'
import type { ServerSession } from './server-session'

export type ServerTabSlot = 'dock' | 'side'

/** components receiving the prop `session` */
export const serverTabParts = shallowReactive<Record<ServerTabSlot, Component[]>>({ dock: [], side: [] })

export function addServerTabPart(slot: ServerTabSlot, component: Component): void {
  serverTabParts[slot] = [...serverTabParts[slot], markRaw(component)]
}

type Listener<T extends unknown[]> = (session: ServerSession, ...args: T) => void

const opened = new Set<Listener<[OpenServerOptions]>>()
const ready = new Set<Listener<[]>>()
const closed = new Set<Listener<[]>>()
const changed = new Set<Listener<[]>>()

/** a tab was created (open its terminal, start its tunnels) */
export const onSessionOpened = (listener: Listener<[OpenServerOptions]>): void => void opened.add(listener)
/** its first folder is listed (run the action chosen for when the server opens) */
export const onSessionReady = (listener: Listener<[]>): void => void ready.add(listener)
/** it closed (its terminals, polling, panels) */
export const onSessionClosed = (listener: Listener<[]>): void => void closed.add(listener)

type ClosingCheck = (session: ServerSession) => boolean | Promise<boolean>
const closingChecks = new Set<ClosingCheck>()

/** before it closes: false keeps it open (unsaved files in the editor) */
export const onSessionClosing = (check: ClosingCheck): void => void closingChecks.add(check)

export async function sessionClosing(session: ServerSession): Promise<boolean> {
  for (const check of closingChecks) if (!(await check(session))) return false
  return true
}

export const sessionOpened = (session: ServerSession, options: OpenServerOptions): void =>
  opened.forEach(listener => listener(session, options))
export const sessionReady = (session: ServerSession): void => ready.forEach(listener => listener(session))
export const sessionClosed = (session: ServerSession): void => closed.forEach(listener => listener(session))

/** what the session remembers changed (a terminal opened or closed) */
export const onSessionChanged = (listener: Listener<[]>): void => void changed.add(listener)
export const sessionChanged = (session: ServerSession): void => changed.forEach(listener => listener(session))

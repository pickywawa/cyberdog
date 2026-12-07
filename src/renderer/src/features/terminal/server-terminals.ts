// The terminals of a server tab, under its explorers: opened with the tab when asked (or chosen for the server),
// closed with it, and remembered with the session.
import { toRaw } from 'vue'
import type { ServerSession } from '../server-tab/server-session'
import { sessionChanged } from '../server-tab/server-tab-parts'
import { isShell } from '../servers/server-labels'
import { closeAllTerminals, createDock, openTerminal, runCommand, type TerminalDock } from './terminal-dock'

const docks = new WeakMap<ServerSession, TerminalDock>()
/** the server tab of a dock (its log opens in the tab's editor) */
const sessionsOfDocks = new WeakMap<TerminalDock, ServerSession>()

export const sessionOfDock = (dock: TerminalDock): ServerSession | undefined => sessionsOfDocks.get(toRaw(dock))

export function dockOf(session: ServerSession): TerminalDock {
  let dock = docks.get(session)
  if (!dock) {
    const server = isShell(session.server) ? session.server : null
    dock = createDock(server, () => session.active.path || undefined)
    docks.set(session, dock)
    sessionsOfDocks.set(toRaw(dock), session)
  }
  return dock
}

export function setTerminalOpen(session: ServerSession, open: boolean): void {
  if (session.terminalOpen === open) return
  session.terminalOpen = open
  sessionChanged(session)
}

export function openServerTerminal(session: ServerSession): void {
  if (isShell(session.server)) openTerminal(dockOf(session))
}

/** Ctrl+`: opens the terminal, goes to it, or closes it from inside */
export function toggleServerTerminal(session: ServerSession): void {
  const dock = dockOf(session)
  if (!dock.panes.length) return openServerTerminal(session)
  if (document.activeElement?.closest('.term-body')) closeAllTerminals(dock)
  else dock.focused?.term.focus()
}

/** runs a command in the terminal under the explorers (a shell in a container, a quick action) */
export function runInServerTerminal(session: ServerSession, command: string): void {
  if (isShell(session.server)) runCommand(dockOf(session), command)
}

export const closeServerTerminals = (session: ServerSession): void => closeAllTerminals(dockOf(session))

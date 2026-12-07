// The terminals of a tab: one or more panes side by side, shells of the tab's server (one SSH session each) and/or
// shells of this computer. What is typed goes to the focused pane, or to all of them while broadcasting; in a pane
// whose session ended, Enter starts a new one.
import type { PublicServer } from '@shared/servers/types'
import { DEFAULT_SETTINGS } from '@shared/settings/types'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { Terminal } from '@xterm/xterm'
import { markRaw, reactive, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { withCredentials } from '../servers/credentials'
import { useSettings } from '../settings/settings-store'
import { terminalColors } from '../settings/theme'
import { notifyDone } from '../notifications/notify'
import { addToHistory, commandOf, InputLine, isPromptLine } from './command-history'

export type TerminalKind = 'ssh' | 'local'

export interface TerminalPane {
  /** stays the same across reconnections (the key of its view) */
  key: string
  /** the id of its session in the main process (a new one after a reconnection) */
  id: string
  kind: TerminalKind
  closed: boolean
  /** the shell of a local terminal */
  shell: string
  term: Terminal
  fit: FitAddon
  search: SearchAddon
  /** its search bar is open; `findAsked` grows each time it is asked again (to focus it) */
  searching: boolean
  findAsked: number
  /** its command palette (history and snippets) is open */
  palette: boolean
  /** the line being typed, for the history */
  input: InputLine
}

export interface TerminalDock {
  /** the server of SSH panes; null for a tab of local terminals only */
  server: PublicServer | null
  panes: TerminalPane[]
  focused: TerminalPane | null
  broadcast: boolean
  /** the folder a new SSH terminal starts in (the explorer's) */
  folder: () => string | undefined
}

/** a terminal of this computer can be opened (not in the Mac App Store edition) */
export const localTerminalAvailable = ref(false)

/** the started hooks: what runs once an SSH terminal is connected (the action chosen for it) */
const startedListeners = new Set<(dock: TerminalDock, pane: TerminalPane) => void>()
export const onTerminalStarted = (listener: (dock: TerminalDock, pane: TerminalPane) => void): void =>
  void startedListeners.add(listener)

/** a command to type in the first SSH terminal of a dock once it is connected */
const pendingCommands = new WeakMap<TerminalDock, string>()

/** the dock of each pane, for the end of its commands */
const docksByPane = new WeakMap<TerminalPane, TerminalDock>()

/** the panes by session id, for the data and the end of a session */
const panesById = new Map<string, TerminalPane>()

const RED = (text: string) => `\x1b[31m${text}\x1b[0m\r\n`
const DIM = (text: string) => `\x1b[2m${text}\x1b[0m\r\n`

export function createDock(
  server: PublicServer | null,
  folder: () => string | undefined = () => undefined,
): TerminalDock {
  return reactive({ server, panes: [], focused: null, broadcast: false, folder }) as TerminalDock
}

const alive = (dock: TerminalDock, pane: TerminalPane, id: string) => dock.panes.includes(pane) && pane.id === id

/** the lines a terminal keeps for scrolling back and searching (Settings › Terminal) */
export const scrollbackLines = (): number => useSettings().settings.termScrollback || DEFAULT_SETTINGS.termScrollback

function newTerminal(): Pick<TerminalPane, 'term' | 'fit' | 'search'> {
  const term = new Terminal({
    fontFamily: 'Menlo, Consolas, "Cascadia Mono", monospace',
    fontSize: 13,
    cursorBlink: true,
    scrollback: scrollbackLines(),
    theme: terminalColors(),
    // the search addon highlights its matches with decorations
    allowProposedApi: true,
  })
  const fit = new FitAddon()
  const search = new SearchAddon()
  term.loadAddon(fit)
  term.loadAddon(search)
  return { term: markRaw(term), fit: markRaw(fit), search: markRaw(search) }
}

export function focusTerminal(dock: TerminalDock, pane: TerminalPane | null): void {
  dock.focused = pane
}

function startedResize(pane: TerminalPane): void {
  pane.fit.fit()
  api.send('term:resize', pane.id, pane.term.cols, pane.term.rows)
}

async function startLocal(dock: TerminalDock, pane: TerminalPane): Promise<void> {
  const id = pane.id
  try {
    const opened = (await api.invoke('lterm:open', id, pane.term.cols, pane.term.rows)) as { shell?: string } | null
    if (!alive(dock, pane, id)) return void api.invoke('conn:close', id)
    pane.shell = opened?.shell ?? ''
    startedResize(pane)
  } catch (error) {
    if (!alive(dock, pane, id)) return
    pane.closed = true
    pane.term.write(RED(errorText(error)))
  }
}

async function startSsh(dock: TerminalDock, pane: TerminalPane, server: PublicServer): Promise<void> {
  const id = pane.id
  pane.term.write(t('term.connecting', { target: `${server.user}@${server.host}` }) + '\r\n')
  try {
    const { cols, rows } = pane.term
    await withCredentials(server, () => api.invoke('term:open', id, server.id, cols, rows, dock.folder()))
    if (!alive(dock, pane, id)) return void api.invoke('conn:close', id)
    startedResize(pane)
    startedListeners.forEach(listener => listener(dock, pane))
    const pending = pendingCommands.get(dock)
    pendingCommands.delete(dock)
    if (pending) api.send('term:write', id, pending)
  } catch (error) {
    if (!alive(dock, pane, id)) return
    pane.closed = true
    pane.term.write(RED(errorText(error)) + DIM(t('term.reconnect_hint')))
  }
}

function startPane(dock: TerminalDock, pane: TerminalPane): Promise<void> {
  pane.closed = false
  if (pane.kind === 'local' || !dock.server) return startLocal(dock, pane)
  return startSsh(dock, pane, dock.server)
}

/** a new session in a pane whose session ended */
function reconnect(dock: TerminalDock, pane: TerminalPane): void {
  panesById.delete(pane.id)
  pane.id = crypto.randomUUID()
  panesById.set(pane.id, pane)
  pane.term.write('\r\n')
  void startPane(dock, pane)
}

/** where the history of a pane is kept: its server, or 'local' */
export const historyKey = (dock: TerminalDock, pane: TerminalPane): string =>
  pane.kind === 'local' || !dock.server ? 'local' : dock.server.id

/** the line of the cursor on the screen, with the rows it wraps from */
function screenLine(term: Terminal): string {
  const buffer = term.buffer.active
  let row = buffer.baseY + buffer.cursorY
  let text = buffer.getLine(row)?.translateToString(true) ?? ''
  while (row > 0 && buffer.getLine(row)?.isWrapped) text = (buffer.getLine(--row)?.translateToString(true) ?? '') + text
  return text
}

/** the text of the cursor's row before the cursor (a prompt ends with a space there) */
function beforeCursor(term: Terminal): string {
  const buffer = term.buffer.active
  return buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(false, 0, buffer.cursorX) ?? ''
}

/** follows what is typed: a command run is added to the history (not in full-screen programs) */
function track(dock: TerminalDock, pane: TerminalPane, data: string): void {
  if (pane.term.buffer.active.type === 'alternate') return pane.input.reset()
  const screen = data.includes('\r') ? screenLine(pane.term) : ''
  const ended = pane.input.feed(data)
  const command = ended && commandOf(ended, screen)
  if (command) addToHistory(historyKey(dock, pane), command)
  if (command && !running.has(pane)) running.set(pane, { command, started: Date.now(), full: false, timer: 0 })
}

/** the command running in a pane, to notify its end (the prompt back) when it was long */
interface RunningCommand {
  command: string
  started: number
  /** a full-screen program was shown (an editor, top…): its end is not notified */
  full: boolean
  timer: number
}
const running = new WeakMap<TerminalPane, RunningCommand>()
/** the output is quiet this long before the prompt is looked for */
const QUIET = 1000

function watchEnd(dock: TerminalDock, pane: TerminalPane): void {
  const run = running.get(pane)
  if (!run) return
  if (pane.term.buffer.active.type === 'alternate') run.full = true
  window.clearTimeout(run.timer)
  run.timer = window.setTimeout(() => {
    if (!isPromptLine(beforeCursor(pane.term)) || running.get(pane) !== run) return
    running.delete(pane)
    if (run.full || pane.closed) return
    const where =
      dock.server && pane.kind !== 'local' ? dock.server.name || dock.server.host : t('notify.this_computer')
    notifyDone(t('notify.command_done', { where }), run.command, run.started)
  }, QUIET)
}

function typeIn(dock: TerminalDock, pane: TerminalPane, data: string): void {
  if (pane.closed) {
    if (data === '\r') reconnect(dock, pane)
    return
  }
  track(dock, pane, data)
  const targets = dock.broadcast ? dock.panes.filter(other => !other.closed) : [pane]
  for (const target of targets) api.send('term:write', target.id, data)
}

/**
 * Opens a terminal (the focused one when there is one and no split is asked). The pane's screen opens its xterm
 * (TerminalScreen.vue), then `connect` starts its session.
 */
export function openTerminal(
  dock: TerminalDock,
  { kind, split = false }: { kind?: TerminalKind; split?: boolean } = {},
) {
  if (dock.focused && !split) return void dock.focused.term.focus()
  const chosen: TerminalKind = kind ?? (dock.server ? 'ssh' : 'local')
  if (chosen === 'local' && !localTerminalAvailable.value) return void toast(t('lterm.unavailable'), true)
  const id = crypto.randomUUID()
  const pane = reactive({
    ...{ key: id, id, kind: chosen, closed: false, shell: '', searching: false, findAsked: 0, palette: false },
    input: markRaw(new InputLine()),
    ...newTerminal(),
  }) as TerminalPane
  pane.term.onData(data => typeIn(dock, pane, data))
  docksByPane.set(pane, dock)
  pane.term.onResize(({ cols, rows }) => api.send('term:resize', pane.id, cols, rows))
  dock.panes.push(pane)
  panesById.set(pane.id, pane)
  focusTerminal(dock, pane)
}

/** types a command (ending with \r to run it) in the focused terminal, or in a new one once it is connected */
export function runCommand(dock: TerminalDock, command: string): void {
  const pane = dock.focused
  if (!pane) {
    pendingCommands.set(dock, command)
    return openTerminal(dock)
  }
  api.send('term:write', pane.id, command)
  pane.term.focus()
}

/** called by the pane's screen once its xterm is open and fitted */
export const connect = (dock: TerminalDock, pane: TerminalPane): Promise<void> => startPane(dock, pane)

export function closeTerminalPane(dock: TerminalDock, pane: TerminalPane): void {
  const index = dock.panes.indexOf(pane)
  if (index < 0) return
  panesById.delete(pane.id)
  api.invoke('conn:close', pane.id).catch(() => {})
  dock.panes.splice(index, 1)
  pane.term.dispose()
  if (dock.focused === pane) focusTerminal(dock, dock.panes.at(-1) ?? null)
  if (dock.panes.length < 2) dock.broadcast = false
  dock.focused?.term.focus()
}

/** what is typed goes to every pane */
export function toggleBroadcast(dock: TerminalDock): void {
  dock.broadcast = !dock.broadcast
  dock.focused?.term.focus()
}

export function closeAllTerminals(dock: TerminalDock): void {
  for (const pane of [...dock.panes]) closeTerminalPane(dock, pane)
}

export function listenToTerminals(): void {
  api.on('term:data', (id, data) => {
    const pane = panesById.get(id)
    if (!pane) return
    // the screen is up to date once written: the prompt is looked for after that
    pane.term.write(data, () => {
      const dock = docksByPane.get(pane)
      if (dock) watchEnd(dock, pane)
    })
  })
  api.on('conn:closed', id => {
    const pane = panesById.get(id)
    if (!pane || pane.closed) return
    pane.closed = true
    pane.term.write('\r\n' + RED(t('term.closed')) + DIM(t('term.reconnect_hint')))
  })
  // the Mac App Store edition has no terminal of this computer
  if (!__MAS__)
    api
      .invoke('lterm:available')
      .then(available => (localTerminalAvailable.value = !!available))
      .catch(() => {})
}

/** the themes of every terminal follow the theme of the application */
export function repaintTerminals(): void {
  const colors = terminalColors()
  for (const pane of panesById.values()) pane.term.options.theme = colors
}

/** the open terminals keep the number of lines chosen in the settings */
export function resizeScrollback(): void {
  const lines = scrollbackLines()
  for (const pane of panesById.values()) pane.term.options.scrollback = lines
}

/** the pane that has the keyboard focus (its terminal, or its search bar) */
export function focusedPane(): TerminalPane | undefined {
  const box = document.activeElement?.closest('.term-pane')
  return box ? [...panesById.values()].find(pane => !!pane.term.element && box.contains(pane.term.element)) : undefined
}

/** opens the search bar of a pane (or focuses it again), with the selection as the text to find */
export function findInTerminal(pane: TerminalPane): void {
  pane.searching = true
  pane.findAsked++
}

export function togglePalette(pane: TerminalPane, open = !pane.palette): void {
  pane.palette = open
  if (!open) pane.term.focus()
}

/** types a text in the pane (as a paste: a multi-line snippet waits for Enter), and runs it when asked */
export function insertInTerminal(pane: TerminalPane, text: string, run: boolean): void {
  togglePalette(pane, false)
  if (pane.closed) return
  pane.term.paste(text)
  // as typed: the command goes to the history too
  if (run) pane.term.input('\r')
}

export function closeTerminalSearch(pane: TerminalPane): void {
  pane.searching = false
  pane.search.clearDecorations()
  pane.term.clearSelection()
  pane.term.focus()
}

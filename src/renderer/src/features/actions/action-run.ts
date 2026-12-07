// Running a quick action on a server tab (or on every server tab open): its result in the Actions view, the form it
// may ask for (then it runs again with the answers, 10 times at most), and the cyberdog: commands of its output.
import type { QuickAction } from '@shared/servers/types'
import { reactive } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as actionCommands from '@shared/actions/action-commands'
import type { ActionCommand, ActionForm } from '@shared/actions/action-commands'
import { confirmChoice } from '../../ui/dialogs/ask'
import { openDialog } from '../../ui/dialogs/dialogs'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { notifyDone } from '../notifications/notify'
import { connectionId } from '../explorer/connection'
import { downloadedToast, openFile } from '../explorer/file-operations'
import { parentOf } from '../explorer/file-format'
import { loadPane, refreshPane } from '../explorer/pane'
import { sessions, showSession } from '../server-tab/open-server'
import type { ServerSession } from '../server-tab/server-session'
import { openPanel } from '../server-views'
import { perSession } from '../server-views/session-state'
import { isShell } from '../servers/server-labels'
import { openServerTerminal, runInServerTerminal } from '../terminal'
import ActionFormDialog from './ActionFormDialog.vue'
import { actionFor } from './launch'

export interface ActionResult {
  server: string
  name: string
  status: 'running' | 'done'
  code?: number
  out?: string
  ms?: number
  /** the files downloaded by cyberdog:download */
  files?: string[]
  open: boolean
}

export interface ActionsView {
  results: ActionResult[]
  /** the help of the cyberdog: commands is shown */
  help: boolean
}

export const actionsViewOf = perSession<ActionsView>(() => ({ results: [], help: false }))

/** a shared action shows its script before it runs: a teammate may have changed it */
export async function reviewShared(action: QuickAction): Promise<boolean> {
  if (!action.teamId) return true
  const field = { name: 'script', label: action.name, type: 'textarea' as const, value: action.script, readOnly: true }
  return !!(await formDialog(t('shared.review'), [field], t('qa.run'), { wide: true }))
}

/** a shared action is sent by id: the main process checks the script reviewed is still the one saved */
const payloadOf = (action: QuickAction) =>
  action.teamId ? { id: action.id, expectedScript: action.script } : action.script

/** one tab per server (the first one opened) */
function openServerSessions(): ServerSession[] {
  const byServer = new Map<string, ServerSession>()
  for (const session of sessions.values())
    if (isShell(session.server) && !byServer.has(session.server.id)) byServer.set(session.server.id, session)
  return [...byServer.values()]
}

/** the forms of several servers are asked one at a time */
let formQueue: Promise<unknown> = Promise.resolve()

function askForm(target: ServerSession, action: QuickAction, form: ActionForm): Promise<Record<string, string> | null> {
  const props = {
    title: form.title || action.name,
    subtitle: `${action.name} · ${target.server.name}`,
    fields: form.fields,
  }
  const asked = formQueue.then(() => openDialog<Record<string, string>>(ActionFormDialog, props, { overlay: true }))
  formQueue = asked.catch(() => {})
  return asked
}

const absolute = (path: string): boolean => path.startsWith('/') && !path.includes('\0')
const quoteShell = (path: string): string => `'${path.replace(/'/g, `'\\''`)}'`
/** Windows servers (/C:/…) need cd "C:/…" */
const cdCommand = (path: string): string =>
  /^\/[A-Za-z]:(\/|$)/.test(path) ? `cd "${path.slice(1).padEnd(3, '/')}"` : `cd ${quoteShell(path)}`

/** every download of the run goes in one transfer */
async function runDownloads(target: ServerSession, result: ActionResult, commands: ActionCommand[]): Promise<void> {
  const paths = commands.filter(c => c.name === 'download' && absolute(c.arg)).map(c => c.arg)
  if (!paths.length) return
  try {
    const files = await api.invoke('files:fetch', await connectionId(target.connection), paths)
    if (files[0]) downloadedToast(files[0])
    if (files.length) result.files = files
  } catch (error) {
    toast(errorText(error), true)
  }
}

async function openPath(target: ServerSession, path: string): Promise<void> {
  const kind = await api.invoke('files:kind', await connectionId(target.connection), path)
  if (!kind) throw new Error(t('qa.not_found', { path }))
  const pane = target.active
  if (kind === 'dir') return loadPane(pane, path)
  pane.pendingSelect = path.slice(path.lastIndexOf('/') + 1)
  await loadPane(pane, parentOf(path))
  await openFile(pane, path)
}

async function runCommand(target: ServerSession, { name, arg }: ActionCommand): Promise<void> {
  if (name === 'notify') toast(arg || '…', false, 6000)
  else if (name === 'url') await api.invoke('link:open', arg)
  else if (name === 'refresh') await Promise.all(target.panes.filter(pane => pane.path).map(refreshPane))
  else if (name === 'open' && absolute(arg)) await openPath(target, arg)
  else if (name === 'terminal') {
    if (absolute(arg)) await loadPane(target.active, arg)
    if (!target.terminalOpen) openServerTerminal(target)
    else if (absolute(arg)) runInServerTerminal(target, `${cdCommand(arg)}\r`)
  }
}

/** the commands run in order; one that fails does not stop the next ones */
async function runCommands(target: ServerSession, result: ActionResult, commands: ActionCommand[]): Promise<void> {
  await runDownloads(target, result, commands)
  for (const command of commands) {
    try {
      await runCommand(target, command)
    } catch (error) {
      toast(errorText(error), true)
    }
  }
}

const roundName = (action: QuickAction, vars: Record<string, string>): string => {
  const answers = Object.entries(vars).map(([key, value]) => `${key}=${value}`)
  return answers.length ? `${action.name} · ${answers.join(' ').slice(0, 120)}` : action.name
}

/** a round that only asked its questions: its result is left out, the next round shows what the script did */
function dropQuestion(view: ActionsView, result: ActionResult): void {
  const index = view.results.indexOf(result)
  if (index >= 0) view.results.splice(index, 1)
}

/** one run on one server; the form asked, if any, makes another round */
async function runRound(
  view: ActionsView,
  target: ServerSession,
  action: QuickAction,
  vars: Record<string, string>,
): Promise<{ result: ActionResult; form: ActionForm | null }> {
  const result = reactive<ActionResult>({
    server: target.server.name,
    name: roundName(action, vars),
    status: 'running',
    open: true,
  })
  view.results.unshift(result)
  try {
    const run = await api.invoke('action:run', await connectionId(target.connection), payloadOf(action), vars)
    Object.assign(result, run, { status: 'done' })
  } catch (error) {
    Object.assign(result, { status: 'done', code: -1, out: errorText(error) })
    return { result, form: null }
  }
  const parsed = actionCommands.parse(result.out ?? '')
  result.out = parsed.output
  await runCommands(target, result, parsed.commands)
  const form = result.code === 0 ? parsed.form : null
  if (form && !parsed.output.trim()) dropQuestion(view, result)
  return { result, form }
}

async function runOnServer(view: ActionsView, target: ServerSession, action: QuickAction): Promise<void> {
  let vars: Record<string, string> = {}
  for (let round = 0; round < 10; round++) {
    const { result, form } = await runRound(view, target, action, vars)
    if (!form) return
    const answers = await askForm(target, action, form)
    if (!answers) {
      result.out = (result.out?.trim() ? result.out.trim() + '\n' : '') + t('qa.form_cancelled')
      if (!view.results.includes(result)) view.results.unshift(result)
      return
    }
    vars = { ...vars, ...answers }
  }
}

const anyFailed = (results: ActionResult[]): boolean => results.some(result => result.code !== 0)

/** a long action ended while the app is in the background: a system notification */
function notifyAction(action: QuickAction, targets: ServerSession[], failed: boolean, started: number): void {
  const n = targets.length
  const server = n === 1 ? (targets[0]?.server.name ?? '') : t('notify.servers', { n })
  const body = t(failed ? 'notify.action_failed' : 'notify.action_done', { server })
  notifyDone(action.name, body, started)
}

/** all: on every server tab open (confirmed); auto: when the server opens, a message says how it ended */
export async function runAction(session: ServerSession, action: QuickAction, { all = false, auto = false } = {}) {
  const targets = (all ? openServerSessions() : [session]).filter(target => actionFor(action, target.server))
  if (!(await reviewShared(action))) return
  const message = t('qa.confirm_all', { name: action.name, n: targets.length })
  if (all && !(await confirmChoice(t('qa.run_all'), message, t('qa.run'), t('btn.cancel')))) return
  const view = actionsViewOf(session)
  const before = view.results.length
  const started = Date.now()
  await Promise.all(targets.map(target => runOnServer(view, target, action)))
  const failed = anyFailed(view.results.slice(0, view.results.length - before))
  notifyAction(action, targets, failed, started)
  if (!auto || session.closed) return
  const text = t(failed ? 'launch.action_failed' : 'launch.action_done', {
    name: action.name,
    server: session.server.name,
  })
  toast(text, failed, 6000, { label: t('launch.see'), run: () => showActions(session) })
}

export function showActions(session: ServerSession): void {
  showSession(session)
  openPanel(session, 'actions')
}

export const clearResults = (view: ActionsView): void => void view.results.splice(0)

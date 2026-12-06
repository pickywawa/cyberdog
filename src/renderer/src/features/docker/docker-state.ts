// The Docker panel of each server tab: containers or images (refreshed every 6 seconds while listed), the actions on
// a container (confirmed, but start and unpause), and the view open instead of the list (logs, inspection).
// A container is targeted by its name: it survives a `--force-recreate`, its id does not.
import type { DockerAction, DockerContainer, DockerImage, DockerInspection } from '@shared/ops/types'
import { markRaw, toRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { createLogView, startLog, stopLog, type LogView } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import { runInServerTerminal } from '../terminal'

export type DockerTab = 'containers' | 'images'
export type ContainerAction = DockerAction | 'recreate'

export type DockerSubview =
  | { type: 'logs'; title: string; log: LogView; container: DockerContainer }
  | { type: 'inspect'; title: string; data: DockerInspection | null; error: string | null }

export interface DockerState {
  tab: DockerTab
  containers: DockerContainer[]
  images: DockerImage[]
  error: string | null
  loaded: boolean
  busy: Set<string>
  view: DockerSubview | null
  polling: boolean
}

export const dockerOf = perSession<DockerState>(() => ({
  tab: 'containers',
  containers: [],
  images: [],
  error: null,
  loaded: false,
  busy: new Set(),
  view: null,
  polling: false,
}))

const connId = (session: ServerSession): Promise<string> => connectionId(session.connection)

export async function pollDocker(session: ServerSession, { force = false } = {}): Promise<void> {
  const state = dockerOf(session)
  if (state.view || (state.polling && !force)) return
  state.polling = true
  try {
    if (state.tab === 'containers') state.containers = await api.invoke('docker:list', await connId(session))
    else state.images = await api.invoke('docker:images', await connId(session))
    state.error = null
  } catch (error) {
    state.error = errorText(error)
  }
  state.loaded = true
  state.polling = false
}

export function showDockerTab(session: ServerSession, tab: DockerTab): void {
  Object.assign(dockerOf(session), { tab, loaded: false })
  void pollDocker(session, { force: true })
}

const ACTION_LABEL_PREFIX: Record<ContainerAction, string> = {
  start: 'svc.',
  stop: 'svc.',
  restart: 'svc.',
  pause: 'docker.',
  unpause: 'docker.',
  recreate: 'docker.',
}
export const actionLabel = (action: ContainerAction): string => t(ACTION_LABEL_PREFIX[action] + action)

async function confirmAction(container: DockerContainer, action: ContainerAction): Promise<boolean> {
  if (action === 'start' || action === 'unpause') return true
  const message = t('docker.confirm.' + action, { name: container.name })
  return confirmChoice(actionLabel(action), message, actionLabel(action), t('btn.cancel'))
}

async function sendAction(session: ServerSession, name: string, action: ContainerAction): Promise<boolean> {
  try {
    if (action === 'recreate') await api.invoke('docker:recreate', await connId(session), name)
    else await api.invoke('docker:action', await connId(session), name, action)
    toast(t('docker.ok.' + action, { name }))
    return true
  } catch (error) {
    toast(t('svc.err', { action: actionLabel(action), unit: name, error: errorText(error) }), true)
    return false
  }
}

/** the logs of that container are open: its state again, and its stream again (it stops with the container) */
async function refreshLogsView(session: ServerSession, view: DockerSubview & { type: 'logs' }, restart: boolean) {
  const state = dockerOf(session)
  try {
    state.containers = await api.invoke('docker:list', await connId(session))
    view.container = state.containers.find(other => other.name === view.container.name) ?? view.container
  } catch {
    // the state stays as it was
  }
  if (state.view === view && restart) void startLog(view.log, { kind: 'docker', id: view.container.name })
}

export async function runContainerAction(
  session: ServerSession,
  container: DockerContainer,
  action: ContainerAction,
): Promise<void> {
  if (!(await confirmAction(container, action))) return
  const state = dockerOf(session)
  state.busy.add(container.name)
  const ok = await sendAction(session, container.name, action)
  state.busy.delete(container.name)
  const view = state.view
  if (view?.type !== 'logs' || view.container.name !== container.name) return pollDocker(session, { force: true })
  await refreshLogsView(session, view, ok && ['start', 'restart', 'recreate'].includes(action))
}

export function showContainerLogs(session: ServerSession, container: DockerContainer): void {
  const log = createLogView(session.connection)
  dockerOf(session).view = { type: 'logs', title: t('docker.logs_of', { name: container.name }), log, container }
  void startLog(log, { kind: 'docker', id: container.name })
}

export async function inspect(session: ServerSession, kind: 'image' | 'container', id: string, name: string) {
  const state = dockerOf(session)
  closeDockerView(session)
  const view: DockerSubview = { type: 'inspect', title: t('docker.inspect_of', { name }), data: null, error: null }
  state.view = view
  const current = (): boolean => toRaw(state.view) === view
  try {
    const data = await api.invoke('docker:inspect', await connId(session), kind, id)
    if (current() && state.view?.type === 'inspect') state.view.data = markRaw(data)
  } catch (error) {
    if (current() && state.view?.type === 'inspect') state.view.error = errorText(error)
  }
}

/** back to the list (the stream of the logs stops) */
export function closeDockerView(session: ServerSession): void {
  const state = dockerOf(session)
  if (state.view?.type === 'logs') stopLog(state.view.log)
  state.view = null
}

/** an interactive shell in the terminal under the explorers (bash when there is one) */
export function containerShell(session: ServerSession, container: DockerContainer): void {
  const sudo = container.sudo ? 'sudo ' : ''
  const shell = "sh -c 'command -v bash >/dev/null && exec bash || exec sh'"
  runInServerTerminal(session, `${sudo}docker exec -it ${container.name} ${shell}\r`)
}

export function stateLevel(state: string): string {
  if (state === 'running') return 'ok'
  if (state === 'exited' || state === 'created') return 'idle'
  return state === 'dead' ? 'crit' : 'warn'
}

export const sortContainers = (containers: DockerContainer[]): DockerContainer[] =>
  [...containers].sort(
    (a, b) => Number(a.state !== 'running') - Number(b.state !== 'running') || a.name.localeCompare(b.name),
  )

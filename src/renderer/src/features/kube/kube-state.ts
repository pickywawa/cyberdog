// The Kubernetes panel of each server tab, through the server's kubectl (kubectl, k3s or microk8s): the context, the
// namespace and the kind listed (refreshed every 10 seconds while shown), the actions on a resource, and the view
// open instead of the list (the logs of a pod or a workload, its description or YAML).
import type { KubeInfo, KubeItem, KubeKind, KubePod, KubeQuery } from '@shared/ops/types'
import { markRaw, toRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as kubeTools from '@shared/kube/kube'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { createLogView, startLog, stopLog, type LogView } from '../logs'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import { runInServerTerminal } from '../terminal'
import type { KubeTarget } from './kube-items'

export type KubeView =
  | { type: 'logs'; title: string; item: KubeItem; container?: string; log: LogView }
  | {
      type: 'text'
      title: string
      target: KubeTarget
      format: 'describe' | 'yaml'
      text: string | null
      error: string | null
    }

export interface KubeState {
  info: KubeInfo | null
  context: string
  /** '' for all of them */
  namespace: string
  namespaces: string[]
  kind: KubeKind
  items: KubeItem[]
  /** `kubectl top` answers: the pods have their CPU and memory */
  metrics: boolean
  query: string
  error: string | null
  loaded: boolean
  /** the resources an action runs on, by key */
  busy: Set<string>
  view: KubeView | null
  polling: boolean
}

export const kubeOf = perSession<KubeState>(() => ({
  info: null,
  context: '',
  namespace: '',
  namespaces: [],
  kind: 'pods',
  items: [],
  metrics: false,
  query: '',
  error: null,
  loaded: false,
  busy: new Set(),
  view: null,
  polling: false,
}))

const connId = (session: ServerSession): Promise<string> => connectionId(session.connection)
const scopeOf = (state: KubeState) => ({ context: state.context || undefined, namespace: state.namespace || undefined })
export const busyKey = (target: KubeTarget): string => `${target.type}/${target.namespace}/${target.name}`

/** one resource: in its own namespace, in the context shown */
const targetOf = (state: KubeState, target: KubeTarget): KubeQuery => ({
  ...scopeOf(state),
  namespace: target.namespace || undefined,
  type: target.type,
  name: target.name,
})

async function loadInfo(session: ServerSession, state: KubeState): Promise<void> {
  const info = await api.invoke('kube:info', await connId(session))
  state.info = info
  if (!state.context || !info.contexts.includes(state.context)) state.context = info.current || info.contexts[0] || ''
  try {
    state.namespaces = await api.invoke('kube:namespaces', await connId(session), scopeOf(state))
  } catch {
    state.namespaces = []
  }
}

export async function pollKube(session: ServerSession, { force = false } = {}): Promise<void> {
  const state = kubeOf(session)
  if (state.view || (state.polling && !force)) return
  state.polling = true
  try {
    // the first load picks the current context: the list asked is the one of that context
    if (!state.info) await loadInfo(session, state)
    const asked = { kind: state.kind, ...scopeOf(state) }
    const unchanged = () =>
      asked.kind === state.kind &&
      asked.context === scopeOf(state).context &&
      asked.namespace === scopeOf(state).namespace
    const list = await api.invoke('kube:list', await connId(session), asked)
    if (unchanged()) Object.assign(state, { items: markRaw(list.items), metrics: list.metrics, error: null })
    if (state.info) state.info.sudo = list.sudo
  } catch (error) {
    state.error = errorText(error)
    state.items = []
  }
  state.loaded = true
  state.polling = false
}

function reload(session: ServerSession, changes: Partial<KubeState>): void {
  Object.assign(kubeOf(session), { ...changes, loaded: false })
  void pollKube(session, { force: true })
}

export function setKind(session: ServerSession, kind: KubeKind): void {
  if (kubeOf(session).kind !== kind) reload(session, { kind, items: [] })
}

export const setNamespace = (session: ServerSession, namespace: string): void => reload(session, { namespace })

export async function setContext(session: ServerSession, context: string): Promise<void> {
  const state = kubeOf(session)
  Object.assign(state, { context, namespace: '', namespaces: [] })
  if (state.info) state.info = { ...state.info, current: context }
  // the list is read again even when the context's details fail (its namespaces stay empty): the failure is shown
  await loadInfo(session, state).catch(error => toast(errorText(error), true))
  reload(session, {})
}

export const setKubeQuery = (session: ServerSession, query: string): void => void (kubeOf(session).query = query)

const CONFIRMED: Partial<Record<string, string>> = { delete: 'kube.confirm_delete', restart: 'kube.confirm_restart' }

export async function runKubeAction(
  session: ServerSession,
  item: KubeItem,
  action: NonNullable<KubeQuery['action']>,
  replicas?: number,
): Promise<void> {
  const state = kubeOf(session)
  const confirmKey = CONFIRMED[action]
  const label = t('kube.' + action)
  if (confirmKey && !(await confirmChoice(label, t(confirmKey, { name: item.name }), label, t('btn.cancel')))) return
  const key = busyKey(item)
  state.busy.add(key)
  try {
    await api.invoke('kube:action', await connId(session), { ...targetOf(state, item), action, replicas })
    toast(t('kube.ok_' + action, { name: item.name, n: replicas }))
  } catch (error) {
    toast(errorText(error), true)
  }
  state.busy.delete(key)
  if (!state.view) reload(session, {})
}

export async function scaleWorkload(session: ServerSession, item: KubeItem): Promise<void> {
  const current = item.type === 'deployment' || item.type === 'statefulset' ? item.desired : 1
  const values = await formDialog(
    t('kube.scale_title', { name: item.name }),
    [{ name: 'replicas', label: t('kube.replicas'), type: 'number', value: String(current) }],
    t('kube.scale'),
  )
  if (!values) return
  const replicas = Number(values.replicas)
  if (!Number.isSafeInteger(replicas) || replicas < 0 || replicas > 1000) return toast(t('kube.replicas_invalid'), true)
  await runKubeAction(session, item, 'scale', replicas)
}

/** an interactive shell in the pod, in the terminal under the explorers */
export function podShell(session: ServerSession, pod: KubePod, container?: string): void {
  const state = kubeOf(session)
  try {
    const target = { bin: state.info?.bin, sudo: state.info?.sudo, ...scopeOf(state), namespace: pod.namespace }
    runInServerTerminal(session, kubeTools.execCommand({ ...target, pod: pod.name, container }) + '\r')
  } catch (error) {
    toast(errorText(error), true)
  }
}

/** the logs of a pod (of one of its containers) or of a workload */
export function showKubeLogs(session: ServerSession, item: KubeItem, container?: string): void {
  const state = kubeOf(session)
  closeKubeView(session)
  const log = createLogView(session.connection)
  const chosen =
    item.type === 'pod' ? (container ?? (item.containers.length > 1 ? item.containers[0] : undefined)) : undefined
  state.view = { type: 'logs', title: t('kube.logs_of', { name: item.name }), item, container: chosen, log }
  const spec =
    item.type === 'pod'
      ? { ...scopeOf(state), namespace: item.namespace, pod: item.name, container: chosen }
      : targetOf(state, item)
  void startLog(log, { ...spec, kind: 'kube' })
}

export async function showKubeText(
  session: ServerSession,
  target: KubeTarget,
  format: 'describe' | 'yaml' = 'describe',
): Promise<void> {
  const state = kubeOf(session)
  closeKubeView(session)
  const title = `${target.kind ?? target.type} · ${target.name}`
  const view: KubeView = { type: 'text', title, target, format, text: null, error: null }
  state.view = view
  const current = () => (toRaw(state.view) === view && state.view?.type === 'text' ? state.view : null)
  try {
    const text = await api.invoke('kube:text', await connId(session), { ...targetOf(state, target), format })
    const shown = current()
    if (shown) shown.text = text
  } catch (error) {
    const shown = current()
    if (shown) shown.error = errorText(error)
  }
}

/** back to the list (the stream of the logs stops) */
export function closeKubeView(session: ServerSession): void {
  const state = kubeOf(session)
  if (state.view?.type === 'logs') stopLog(state.view.log)
  state.view = null
}

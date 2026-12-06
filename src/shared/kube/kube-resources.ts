// The resources of `kubectl get -o json` as the list shows them; the summaries follow `kubectl get` (pod status,
// READY, RESTARTS…). Pure: the main process summarizes, the interface reads the same shapes.
import type {
  KubeEvent,
  KubeIngress,
  KubeItem,
  KubeLevel,
  KubeNode,
  KubePod,
  KubeService,
  KubeWorkload,
} from '../ops/types'

/* eslint-disable @typescript-eslint/no-explicit-any -- the JSON of kubectl, read field by field */
type Json = Record<string, any>

const SINGULAR: Record<string, KubeItem['type']> = {
  Pod: 'pod',
  Deployment: 'deployment',
  StatefulSet: 'statefulset',
  DaemonSet: 'daemonset',
  Service: 'service',
  Ingress: 'ingress',
  Node: 'node',
}

/** ms since the epoch, 0 when unknown */
const ms = (date: unknown): number => (date ? Date.parse(String(date)) || 0 : 0)

const resource = (metadata: Json) => ({
  name: metadata.name as string,
  namespace: metadata.namespace as string,
  created: ms(metadata.creationTimestamp),
})

const FAILED =
  /CrashLoopBackOff|Error|ErrImagePull|ImagePullBackOff|InvalidImageName|CreateContainerConfigError|OOMKilled|Failed|Evicted|Unknown|ContainerStatusUnknown/

function levelOfReason(reason: string): KubeLevel {
  if (FAILED.test(reason)) return 'crit'
  if (reason === 'Running') return 'ok'
  return /^(Completed|Succeeded|Terminating)$/.test(reason) ? 'idle' : 'warn'
}

const initDone = (container: Json): boolean => container.state?.terminated?.exitCode === 0

/** Init:<reason> or Init:<done>/<all> while the init containers run */
function initReason(init: Json, status: Json, spec: Json): string {
  const waiting = init.state?.waiting?.reason
  const terminated = init.state?.terminated
  if (waiting && waiting !== 'PodInitializing') return 'Init:' + waiting
  if (terminated) return 'Init:' + (terminated.reason || 'Error')
  const done = (status.initContainerStatuses || []).filter(initDone).length
  return `Init:${done}/${(spec.initContainers || []).length}`
}

function terminatedReason(terminated: Json): string {
  if (terminated.reason) return terminated.reason
  return terminated.signal ? 'Signal:' + terminated.signal : 'ExitCode:' + terminated.exitCode
}

/** the STATUS column of `kubectl get pods` */
function podReason(pod: Json): string {
  const status = pod.status || {}
  if (pod.metadata?.deletionTimestamp) return 'Terminating'
  const init = (status.initContainerStatuses || []).find((container: Json) => !initDone(container))
  if (init) return initReason(init, status, pod.spec || {})
  return containersReason(status.containerStatuses || [], status.reason || status.phase || 'Unknown')
}

/** the reason of the last container waiting or ended, else the pod's own */
function containersReason(containers: Json[], reason: string): string {
  for (const container of containers) {
    if (container.state?.waiting?.reason) reason = container.state.waiting.reason
    else if (container.state?.terminated) reason = terminatedReason(container.state.terminated)
  }
  return reason
}

const ownerOf = (metadata: Json): string => {
  const owner = metadata.ownerReferences?.[0]
  return owner ? `${owner.kind}/${owner.name}` : ''
}

export function pod(item: Json): KubePod {
  const status = item.status || {}
  const containers: Json[] = item.spec?.containers || []
  const states: Json[] = status.containerStatuses || []
  const reason = podReason(item)
  const ready = states.filter(container => container.ready).length
  const level = levelOfReason(reason)
  return {
    kind: 'Pod',
    type: 'pod',
    ...resource(item.metadata),
    status: reason,
    ready: `${ready}/${containers.length}`,
    level: level === 'ok' && ready < containers.length ? 'warn' : level,
    restarts: states.reduce((sum, container) => sum + (container.restartCount || 0), 0),
    lastTerm: states.map(container => container.lastState?.terminated?.reason).find(Boolean) || '',
    node: item.spec?.nodeName || '',
    ip: status.podIP || '',
    containers: containers.map(container => container.name),
    images: containers.map(container => container.image),
    owner: ownerOf(item.metadata),
  }
}

/** desired, ready and updated replicas; a DaemonSet counts the nodes it runs on */
function replicas(item: Json): { desired: number; ready: number; updated: number } {
  const status = item.status || {}
  if (item.kind === 'DaemonSet')
    return {
      desired: status.desiredNumberScheduled || 0,
      ready: status.numberReady || 0,
      updated: status.updatedNumberScheduled || 0,
    }
  return { desired: item.spec?.replicas ?? 1, ready: status.readyReplicas || 0, updated: status.updatedReplicas || 0 }
}

function replicaLevel(ready: number, desired: number): KubeLevel {
  if (ready >= desired) return desired ? 'ok' : 'idle'
  return ready === 0 ? 'crit' : 'warn'
}

export function workload(item: Json): KubeWorkload {
  const { desired, ready, updated } = replicas(item)
  return {
    kind: item.kind,
    type: SINGULAR[item.kind] as KubeWorkload['type'],
    ...resource(item.metadata),
    ready: `${ready}/${desired}`,
    desired,
    updated,
    level: replicaLevel(ready, desired),
    images: (item.spec?.template?.spec?.containers || []).map((container: Json) => container.image),
    scalable: item.kind !== 'DaemonSet',
  }
}

const addresses = (status: Json): string[] =>
  (status?.loadBalancer?.ingress || []).map((entry: Json) => entry.ip || entry.hostname)

/** 80→8080:31000/TCP: the port, its target when different, its node port, the protocol */
function portText(port: Json): string {
  const target = port.targetPort != null && String(port.targetPort) !== String(port.port) ? '→' + port.targetPort : ''
  return `${port.port}${target}${port.nodePort ? ':' + port.nodePort : ''}/${port.protocol || 'TCP'}`
}

export function service(item: Json): KubeService {
  const spec = item.spec || {}
  const external = [...addresses(item.status), ...(spec.externalIPs || [])].filter(Boolean)
  return {
    kind: 'Service',
    type: 'service',
    ...resource(item.metadata),
    level: spec.type === 'LoadBalancer' && !external.length ? 'warn' : 'ok',
    svcType: spec.type || 'ClusterIP',
    clusterIP: spec.clusterIP || '',
    external,
    ports: (spec.ports || []).map(portText),
  }
}

/** web:80, from the networking.k8s.io/v1 backend or the older extensions/v1beta1 one */
function backendText(backend: Json | undefined): string {
  const service = backend?.service
  if (service) return `${service.name}:${service.port?.number ?? service.port?.name ?? ''}`
  return backend?.serviceName ? `${backend.serviceName}:${backend.servicePort}` : '?'
}

const routesOf = (rules: Json[]): string[] =>
  rules.flatMap(rule =>
    (rule.http?.paths || []).map(
      (path: Json) => `${rule.host || '*'}${path.path || '/'} → ${backendText(path.backend)}`,
    ),
  )

export function ingress(item: Json): KubeIngress {
  const spec = item.spec || {}
  const rules: Json[] = spec.rules || []
  const address = addresses(item.status).filter(Boolean)
  return {
    kind: 'Ingress',
    type: 'ingress',
    ...resource(item.metadata),
    level: address.length ? 'ok' : 'warn',
    hosts: [...new Set(rules.map(rule => rule.host).filter(Boolean))] as string[],
    routes: routesOf(rules),
    address,
    className: spec.ingressClassName || item.metadata.annotations?.['kubernetes.io/ingress.class'] || '',
    tls: !!(spec.tls || []).length,
  }
}

const rolesOf = (labels: Json | undefined): string[] => {
  const roles = Object.keys(labels || {})
    .filter(key => key.startsWith('node-role.kubernetes.io/'))
    .map(key => key.split('/')[1])
    .filter(Boolean) as string[]
  return roles.length ? roles : ['worker']
}

function nodeLevel(ready: boolean, pressure: string[], unschedulable: boolean): KubeLevel {
  if (!ready) return 'crit'
  return pressure.length || unschedulable ? 'warn' : 'ok'
}

export function node(item: Json): KubeNode {
  const status = item.status || {}
  const conditions: Json[] = status.conditions || []
  const ready = conditions.find(condition => condition.type === 'Ready')?.status === 'True'
  const pressure = conditions
    .filter(condition => condition.type !== 'Ready' && condition.status === 'True')
    .map(condition => condition.type as string)
  const unschedulable = !!item.spec?.unschedulable
  return {
    kind: 'Node',
    type: 'node',
    ...resource(item.metadata),
    namespace: '',
    status: (ready ? 'Ready' : 'NotReady') + (unschedulable ? ',SchedulingDisabled' : ''),
    level: nodeLevel(ready, pressure, unschedulable),
    pressure,
    roles: rolesOf(item.metadata.labels),
    ...machineOf(status),
  }
}

/** the version, system, capacity and address of a node */
function machineOf(status: Json): Pick<KubeNode, 'version' | 'os' | 'cpu' | 'memory' | 'ip'> {
  const info = status.nodeInfo || {}
  const capacity = status.capacity || {}
  return {
    version: info.kubeletVersion || '',
    os: info.osImage || '',
    cpu: capacity.cpu || '',
    memory: capacity.memory || '',
    ip: (status.addresses || []).find((address: Json) => address.type === 'InternalIP')?.address || '',
  }
}

/** the last time an event happened, whichever API version wrote it */
const lastSeen = (item: Json): number =>
  ms(item.lastTimestamp) ||
  ms(item.eventTime) ||
  ms(item.series?.lastObservedTime) ||
  ms(item.metadata?.creationTimestamp)

/** the object an event is about: Pod/web-1 */
function eventObject(item: Json): Pick<KubeEvent, 'object' | 'objectType' | 'objectName'> {
  const object = item.involvedObject || item.regarding || {}
  return {
    object: `${object.kind || '?'}/${object.name || '?'}`,
    objectType: SINGULAR[object.kind] ?? null,
    objectName: object.name || '',
  }
}

export function event(item: Json): KubeEvent {
  const last = lastSeen(item)
  return {
    kind: 'Event',
    type: 'event',
    ...resource(item.metadata),
    created: last,
    last,
    level: item.type === 'Warning' ? 'warn' : 'idle',
    eventType: item.type || 'Normal',
    reason: item.reason || '',
    message: (item.message || item.note || '').trim(),
    ...eventObject(item),
    count: item.count || item.series?.count || 1,
  }
}

const BY_KIND: Record<string, (item: Json) => KubeItem> = {
  Pod: pod,
  Deployment: workload,
  StatefulSet: workload,
  DaemonSet: workload,
  Service: service,
  Ingress: ingress,
  Node: node,
  Event: event,
}

const LEVEL_ORDER: Record<KubeLevel, number> = { crit: 0, warn: 1, ok: 2, idle: 3 }

/** events: the latest first; the rest: the problems first, then by namespace and name */
function compare(a: KubeItem, b: KubeItem): number {
  if (a.kind === 'Event' && b.kind === 'Event') return (b.last || 0) - (a.last || 0)
  return (
    LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
    (a.namespace || '').localeCompare(b.namespace || '') ||
    a.name.localeCompare(b.name)
  )
}

/** the items of `kubectl get -o json` Cyberdog shows, sorted */
export function summarize(json: unknown): KubeItem[] {
  const items: Json[] = (json as Json | null)?.items || []
  return items
    .filter(item => Object.hasOwn(BY_KIND, item.kind))
    .map(item => (BY_KIND[item.kind] as (item: Json) => KubeItem)(item))
    .sort(compare)
}

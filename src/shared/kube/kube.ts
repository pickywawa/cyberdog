// Kubernetes over SSH with the server's kubectl (or k3s / microk8s kubectl). Pure: the main process builds every
// kubectl argument list from here; the summaries of the resources are in kube-resources.ts.
import type { KubeKind, KubeQuery } from '../ops/types'

/** DNS-1123 object and namespace names */
export const NAME = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/
const CONTAINER = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/
/** any context name: passed as one quoted argument */
export const CONTEXT = /^[^\0\r\n-][^\0\r\n]{0,252}$/
export const KINDS: Record<KubeKind, string[]> = {
  pods: ['pods'],
  workloads: ['deployments', 'statefulsets', 'daemonsets'],
  services: ['services'],
  ingresses: ['ingresses'],
  nodes: ['nodes'],
  events: ['events'],
}
export const BINARIES = [
  'kubectl',
  'k3s kubectl',
  'microk8s kubectl',
  '/snap/bin/microk8s kubectl',
  '/usr/local/bin/k3s kubectl',
]

function check(pattern: RegExp, value: unknown, what: string): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('invalid ' + what)
  return value
}

interface Scope {
  context?: string | undefined
  namespace?: string | null | undefined
}

/** --context, then -n <namespace> (-A for all of them) unless the resource is cluster-wide */
function scope({ context, namespace }: Scope, clusterWide = false): string[] {
  const contextArgs = context ? ['--context', check(CONTEXT, context, 'context')] : []
  if (clusterWide) return contextArgs
  return [...contextArgs, ...(namespace ? ['-n', check(NAME, namespace, 'namespace')] : ['-A'])]
}

export function listArgs(query: KubeQuery): string[] {
  const kinds = query.kind && Object.hasOwn(KINDS, query.kind) ? KINDS[query.kind] : null
  if (!kinds) throw new Error('invalid kind')
  return ['get', kinds.join(','), '-o', 'json', '--request-timeout=15s', ...scope(query, query.kind === 'nodes')]
}

export const topArgs = (query: KubeQuery): string[] => [
  'top',
  'pods',
  '--no-headers',
  '--request-timeout=10s',
  ...scope(query),
]

/** one resource: its singular kind, its name and the scope arguments */
function target(query: KubeQuery): { kind: string; name: string; args: string[] } {
  const kind = check(/^(pod|deployment|statefulset|daemonset|service|ingress|node)$/, query.type, 'type')
  const name = check(NAME, query.name, 'name')
  const node = kind === 'node'
  const namespace = node ? null : check(NAME, query.namespace, 'namespace')
  return { kind, name, args: scope({ context: query.context, namespace }, node) }
}

export function textArgs(query: KubeQuery): string[] {
  const { kind, name, args } = target(query)
  if (query.format === 'yaml') return ['get', kind, name, '-o', 'yaml', '--request-timeout=15s', ...args]
  if (query.format === 'describe') return ['describe', kind, name, '--request-timeout=15s', ...args]
  throw new Error('invalid format')
}

function scaleArgs(kind: string, name: string, replicas: unknown): string[] {
  if (!Number.isSafeInteger(replicas) || (replicas as number) < 0 || (replicas as number) > 1000)
    throw new Error('invalid replicas')
  return ['scale', `${kind}/${name}`, `--replicas=${replicas}`]
}

export function actionArgs(query: KubeQuery): string[] {
  const { kind, name, args } = target(query)
  if (query.action === 'delete' && kind === 'pod') return ['delete', 'pod', name, '--wait=false', ...args]
  if (query.action === 'restart' && /^(deployment|statefulset|daemonset)$/.test(kind))
    return ['rollout', 'restart', `${kind}/${name}`, ...args]
  if (query.action === 'scale' && /^(deployment|statefulset)$/.test(kind))
    return [...scaleArgs(kind, name, query.replicas), ...args]
  throw new Error('invalid action')
}

export interface KubeLogQuery extends Pick<KubeQuery, 'context' | 'namespace' | 'type' | 'name'> {
  pod?: string
  container?: string
}

/** the live logs of a pod (one container) or of a workload (kubectl picks one of its pods) */
export function logArgs(query: KubeLogQuery): string[] {
  const args = ['logs', '-f', '--tail=300', '--timestamps=false']
  if (query.type && query.type !== 'pod') {
    const { kind, name, args: scoped } = target(query)
    return [...args, `${kind}/${name}`, '--all-containers', '--max-log-requests=10', ...scoped]
  }
  const scoped = scope({ context: query.context, namespace: check(NAME, query.namespace, 'namespace') })
  const container = query.container ? ['-c', check(CONTAINER, query.container, 'container')] : []
  return [...args, check(NAME, query.pod, 'pod'), ...container, ...scoped]
}

export const contextsArgs = (): string[] => ['config', 'get-contexts', '-o', 'name']
export const currentArgs = (): string[] => ['config', 'current-context']
export const namespacesArgs = (query: KubeQuery): string[] => [
  'get',
  'namespaces',
  '-o',
  'jsonpath={.items[*].metadata.name}',
  '--request-timeout=10s',
  ...scope(query, true),
]

const UNITS: Record<string, number> = { Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4, K: 1e3, M: 1e6, G: 1e9 }
const CPU_UNITS: Record<string, number> = { m: 1, n: 1e-6, u: 1e-3 }

/** "8029804Ki" -> bytes, null when unreadable */
export function bytes(quantity: string): number | null {
  const [, value, unit = ''] = String(quantity).match(/^(\d+(?:\.\d+)?)([KMGT]i?)?$/) ?? []
  return value ? Math.round(Number(value) * (UNITS[unit] ?? 1)) : null
}

/** "250m" -> millicores ("2" cores -> 2000), null when unreadable */
export function millicores(quantity: string): number | null {
  const [, value, unit = ''] = String(quantity).match(/^(\d+(?:\.\d+)?)(m|n|u)?$/) ?? []
  return value ? Number(value) * (CPU_UNITS[unit] ?? 1000) : null
}

/** `kubectl top pods --no-headers` (with -A, the namespace comes first) -> "ns/name" -> cpu (millicores), memory */
export function parseTop(out: string, namespace?: string): Map<string, { cpu: number; memory: number }> {
  const usage = new Map<string, { cpu: number; memory: number }>()
  for (const line of String(out).split('\n')) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 3 || /^(error|W\d{4}|E\d{4})/i.test(fields[0] ?? '')) continue
    const [ns, name] = fields.length >= 4 ? fields : [namespace, fields[0]]
    const cpu = millicores(fields[fields.length - 2] ?? '')
    const memory = bytes(fields[fields.length - 1] ?? '')
    if (cpu != null && memory != null) usage.set(`${ns}/${name}`, { cpu, memory })
  }
  return usage
}

const ERRORS: Array<[KubeError, RegExp]> = [
  ['missing', /command not found|not found: kubectl|kubectl: not found|No such file or directory.*kubectl/i],
  [
    'permission',
    /permission denied|Insufficient permissions to access MicroK8s|unable to read client-cert|error loading config file/i,
  ],
  [
    'unreachable',
    /connection to the server .* was refused|Unable to connect to the server|no configuration has been provided|current-context is not set|dial tcp/i,
  ],
  ['forbidden', /forbidden/i],
  ['noingress', /the server doesn't have a resource type "ingresses"/i],
]

export type KubeError = 'missing' | 'permission' | 'unreachable' | 'forbidden' | 'noingress'

/** the kubectl errors worth a clearer message */
export const errorKind = (out: string): KubeError | null => ERRORS.find(([, pattern]) => pattern.test(out))?.[0] ?? null

export const q = (value: string): string => `'${String(value).replace(/'/g, `'\\''`)}'`

export interface KubeShell {
  bin?: string
  sudo?: boolean
  context?: string
  namespace: string
  pod: string
  container?: string
}

/** the command typed in the terminal for a shell in a pod (bash when present, otherwise sh) */
export function execCommand({ bin = 'kubectl', sudo = false, context, namespace, pod, container }: KubeShell): string {
  const args = [
    ...['exec', '-it', check(NAME, pod, 'pod')],
    ...(container ? ['-c', check(CONTAINER, container, 'container')] : []),
    ...scope({ context, namespace: check(NAME, namespace, 'namespace') }),
    ...['--', 'sh', '-c', 'command -v bash >/dev/null && exec bash || exec sh'],
  ]
  if (!BINARIES.includes(bin)) throw new Error('invalid binary')
  return `${sudo ? 'sudo ' : ''}${bin} ${args.map(q).join(' ')}`
}

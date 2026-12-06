// How the Kubernetes resources read in the list: a line under the name and chips, by kind; the search; what each
// resource can do (logs, shell, describe, scale, restart, delete).
import type { KubeEvent, KubeItem, KubeKind, KubeLevel } from '@shared/ops/types'
import { kubeTools } from '../../services/shared-modules'
import { uptimeText } from '../dashboard/health'
import { sizeOf } from '../explorer/file-format'

type Translate = (key: string, vars?: Record<string, unknown>) => string

/** [kind, icon] */
export const KINDS: ReadonlyArray<readonly [KubeKind, string]> = [
  ['pods', 'box'],
  ['workloads', 'grid'],
  ['services', 'link'],
  ['ingresses', 'globe'],
  ['nodes', 'server'],
  ['events', 'alert'],
]

/** a resource kubectl can describe: an item of the list, or the object an event is about */
export interface KubeTarget {
  type: string
  name: string
  namespace: string
  kind?: string
}

export interface Chip {
  text: string
  level: KubeLevel
}

export interface KubeRowText {
  title: string
  sub: string
  chips: Chip[]
}

export const ageText = (ms: number, now: number, t: Translate): string =>
  ms ? uptimeText(Math.max(0, (now - ms) / 1000), t) : '—'

export function cpuText(millicores: number): string {
  return millicores >= 1000 ? `${(millicores / 1000).toFixed(1)} CPU` : `${Math.round(millicores)}m`
}

function searchText(item: KubeItem): string {
  const words: unknown[] = [item.name, item.namespace]
  if ('status' in item) words.push(item.status)
  if ('images' in item) words.push(...item.images)
  if (item.type === 'pod') words.push(item.node)
  if (item.type === 'ingress') words.push(...item.hosts)
  if (item.type === 'event') words.push(item.reason, item.message, item.object)
  return words.join(' ').toLowerCase()
}

export const matchesQuery = (item: KubeItem, query: string): boolean =>
  !query || searchText(item).includes(query.toLowerCase())

/** the number of resources of each level (the summary above the list) */
export function levelCounts(items: KubeItem[]): Array<[level: 'ok' | 'warn' | 'crit', count: number]> {
  const levels = ['ok', 'warn', 'crit'] as const
  return levels.map(level => [level, items.filter(item => item.level === level).length] as [typeof level, number])
}

const chip = (text: string, level: KubeLevel = 'idle'): Chip => ({ text, level })

function podText(item: KubeItem & { type: 'pod' }, prefix: string, ctx: Context): KubeRowText {
  const chips = [chip(item.status, item.level), chip(item.ready, item.level === 'ok' ? 'ok' : 'idle')]
  if (item.restarts) {
    const last = item.lastTerm ? ` · ${item.lastTerm}` : ''
    chips.push(chip(`↻ ${item.restarts}${last}`, item.restarts >= 5 ? 'crit' : 'warn'))
  }
  if (item.cpu != null) chips.push(chip(cpuText(item.cpu)), chip(sizeOf(item.memory ?? 0)))
  const node = item.node ? `${item.node} · ` : ''
  return { title: item.name, sub: `${prefix}${node}${ageText(item.created, ctx.now, ctx.t)}`, chips }
}

function serviceText(item: KubeItem & { type: 'service' }, prefix: string, ctx: Context): KubeRowText {
  const ports = item.ports.length ? ` · ${item.ports.join(', ')}` : ''
  let chips: Chip[] = []
  if (item.external.length) chips = [chip(item.external.join(', '), 'ok')]
  else if (item.svcType === 'LoadBalancer') chips = [chip(ctx.t('kube.pending'), 'warn')]
  return { title: item.name, sub: `${prefix}${item.svcType} · ${item.clusterIP}${ports}`, chips }
}

function ingressText(item: KubeItem & { type: 'ingress' }, prefix: string, ctx: Context): KubeRowText {
  const chips: Chip[] = []
  if (item.className) chips.push(chip(item.className))
  if (item.tls) chips.push(chip('TLS', 'ok'))
  const address = item.address.join(', ')
  chips.push(address ? chip(address, 'ok') : chip(ctx.t('kube.pending'), 'warn'))
  return { title: item.name, sub: `${prefix}${item.routes.join(' · ') || '—'}`, chips }
}

function nodeText(item: KubeItem & { type: 'node' }): KubeRowText {
  const parts = [item.roles.join(', '), item.version, item.ip]
  if (item.cpu) parts.push(`${item.cpu} CPU`)
  if (item.memory) parts.push(sizeOf(kubeTools.bytes(item.memory) ?? 0))
  return {
    title: item.name,
    sub: parts.join(' · '),
    chips: [chip(item.status, item.level), ...item.pressure.map(p => chip(p, 'warn'))],
  }
}

function eventText(item: KubeEvent, prefix: string, ctx: Context): KubeRowText {
  const count = item.count > 1 ? ` · ×${item.count}` : ''
  const sub = `${prefix}${ctx.t('kube.ago', { time: ageText(item.last, ctx.now, ctx.t) })}${count}`
  return { title: `${item.reason} · ${item.object}`, sub, chips: [] }
}

interface Context {
  now: number
  t: Translate
}

/** the text of a row; the namespace is shown when the list covers all of them */
export function rowText(item: KubeItem, showNamespace: boolean, ctx: Context): KubeRowText {
  const prefix = showNamespace && item.namespace ? `${item.namespace} · ` : ''
  switch (item.type) {
    case 'pod':
      return podText(item, prefix, ctx)
    case 'service':
      return serviceText(item, prefix, ctx)
    case 'ingress':
      return ingressText(item, prefix, ctx)
    case 'node':
      return nodeText(item)
    case 'event':
      return eventText(item, prefix, ctx)
    default: {
      const sub = `${item.kind} · ${prefix}${item.images.join(', ') || '—'} · ${ageText(item.created, ctx.now, ctx.t)}`
      return { title: item.name, sub, chips: [chip(item.ready, item.level)] }
    }
  }
}

/** the object an event is about, when it can be described */
export function eventTarget(event: KubeEvent): KubeTarget | null {
  if (!event.objectType) return null
  const kind = event.object.split('/')[0]
  return { type: event.objectType, name: event.objectName, namespace: event.namespace, kind }
}

export type KubeAction = 'shell' | 'logs' | 'describe' | 'scale' | 'restart' | 'delete'

/** what a resource offers, in the order of its buttons */
export function actionsOf(item: KubeItem): KubeAction[] {
  switch (item.type) {
    case 'pod':
      return ['shell', 'logs', 'describe', 'delete']
    case 'deployment':
    case 'statefulset':
    case 'daemonset':
      return item.scalable ? ['logs', 'scale', 'describe', 'restart'] : ['logs', 'describe', 'restart']
    case 'event':
      return []
    default:
      return ['describe']
  }
}

export const hasLogs = (item: KubeItem): boolean => actionsOf(item).includes('logs')

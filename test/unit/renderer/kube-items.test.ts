import type { KubeEvent, KubeNode, KubePod, KubeWorkload } from '@shared/ops/types'
import { describe, expect, it } from 'vitest'
import {
  actionsOf,
  cpuText,
  eventTarget,
  levelCounts,
  matchesQuery,
  rowText,
} from '../../../src/renderer/src/features/kube/kube-items'

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)
const NOW = Date.UTC(2026, 0, 2)
const ctx = { now: NOW, t }

const pod: KubePod = {
  kind: 'Pod',
  type: 'pod',
  name: 'web-1',
  namespace: 'shop',
  created: NOW - 2 * 3600 * 1000,
  level: 'warn',
  status: 'Running',
  ready: '1/2',
  restarts: 6,
  lastTerm: 'OOMKilled',
  node: 'node-a',
  ip: '10.0.0.4',
  containers: ['web', 'sidecar'],
  images: ['nginx:1.27'],
  owner: 'ReplicaSet/web',
  cpu: 1500,
  memory: 2048,
}

const deployment: KubeWorkload = {
  kind: 'Deployment',
  type: 'deployment',
  name: 'web',
  namespace: 'shop',
  created: NOW,
  level: 'ok',
  ready: '2/2',
  desired: 2,
  updated: 2,
  images: ['nginx:1.27'],
  scalable: true,
}

const node: KubeNode = {
  kind: 'Node',
  type: 'node',
  name: 'node-a',
  namespace: '',
  created: NOW,
  level: 'warn',
  status: 'Ready',
  pressure: ['DiskPressure'],
  roles: ['control-plane'],
  version: 'v1.31',
  os: 'Debian',
  cpu: '4',
  memory: '2048Ki',
  ip: '10.0.0.1',
}

const event: KubeEvent = {
  kind: 'Event',
  type: 'event',
  name: 'web-1.17',
  namespace: 'shop',
  created: NOW - 60000,
  last: NOW - 60000,
  level: 'warn',
  eventType: 'Warning',
  reason: 'BackOff',
  message: 'Back-off restarting failed container',
  object: 'Pod/web-1',
  objectType: 'pod',
  objectName: 'web-1',
  count: 3,
}

describe('kube items', () => {
  it('describes a pod with its node, age, restarts and metrics', () => {
    expect(rowText(pod, true, ctx)).toEqual({
      title: 'web-1',
      sub: 'shop · node-a · 2time.h 0time.m',
      chips: [
        { text: 'Running', level: 'warn' },
        { text: '1/2', level: 'idle' },
        { text: '↻ 6 · OOMKilled', level: 'crit' },
        { text: '1.5 CPU', level: 'idle' },
        { text: '2.0 KB', level: 'idle' },
      ],
    })
    expect(rowText(pod, false, ctx).sub.startsWith('node-a')).toBe(true)
  })

  it('describes nodes and events', () => {
    expect(rowText(node, true, ctx)).toMatchObject({
      sub: 'control-plane · v1.31 · 10.0.0.1 · 4 CPU · 2.0 MB',
      chips: [
        { text: 'Ready', level: 'warn' },
        { text: 'DiskPressure', level: 'warn' },
      ],
    })
    expect(rowText(event, false, ctx)).toMatchObject({
      title: 'BackOff · Pod/web-1',
      sub: 'kube.ago {"time":"1time.m"} · ×3',
    })
    expect(eventTarget(event)).toEqual({ type: 'pod', name: 'web-1', namespace: 'shop', kind: 'Pod' })
  })

  it('searches names, images and messages', () => {
    expect(matchesQuery(pod, 'NGINX')).toBe(true)
    expect(matchesQuery(event, 'back-off')).toBe(true)
    expect(matchesQuery(deployment, 'redis')).toBe(false)
  })

  it('counts the levels and lists the actions of each resource', () => {
    expect(levelCounts([pod, deployment, node])).toEqual([
      ['ok', 1],
      ['warn', 2],
      ['crit', 0],
    ])
    expect(actionsOf(pod)).toEqual(['shell', 'logs', 'describe', 'delete'])
    expect(actionsOf({ ...deployment, scalable: false })).toEqual(['logs', 'describe', 'restart'])
    expect(actionsOf(event)).toEqual([])
    expect(cpuText(250)).toBe('250m')
  })
})

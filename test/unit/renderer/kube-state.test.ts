// The Kubernetes panel's state: the first load lists the resources of the current context (it used to stay empty).
import { describe, expect, it, vi } from 'vitest'

const calls: Array<[string, unknown]> = []
const answers: Record<string, unknown> = {
  'kube:info': { contexts: ['lab-k3s'], current: 'lab-k3s', bin: 'kubectl', sudo: false },
  'kube:namespaces': ['default', 'shop'],
  'kube:list': { items: [{ kind: 'Pod', name: 'web-1', namespace: 'shop' }], metrics: true, sudo: false },
}
vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    invoke: async (channel: string, _connId: string, query: unknown) => {
      calls.push([channel, query])
      return answers[channel]
    },
  },
}))
vi.mock('../../../src/renderer/src/features/explorer/connection', () => ({ connectionId: async () => 'conn-1' }))
vi.mock('../../../src/renderer/src/features/logs', () => ({}))
vi.mock('../../../src/renderer/src/features/terminal', () => ({}))

const { kubeOf, pollKube, setNamespace } = await import('../../../src/renderer/src/features/kube/kube-state')

const session = () => ({ connection: {} }) as never

describe('pollKube', () => {
  it('lists the pods of the current context on the first load', async () => {
    const s = session()
    await pollKube(s)
    const state = kubeOf(s)
    expect(state.context).toBe('lab-k3s')
    expect(state.items.map(item => item.name)).toEqual(['web-1'])
    expect(state.metrics).toBe(true)
    expect(state.loaded).toBe(true)
    expect(calls.find(([channel]) => channel === 'kube:list')?.[1]).toEqual({
      kind: 'pods',
      context: 'lab-k3s',
      namespace: undefined,
    })
  })

  it('asks the namespace chosen', async () => {
    const s = session()
    await pollKube(s)
    calls.length = 0
    setNamespace(s, 'shop')
    await vi.waitFor(() => expect(calls.some(([channel]) => channel === 'kube:list')).toBe(true))
    expect(calls.find(([channel]) => channel === 'kube:list')?.[1]).toMatchObject({ namespace: 'shop' })
  })

  it('shows the error of a failed list and no stale items', async () => {
    const s = session()
    await pollKube(s)
    answers['kube:list'] = Promise.reject(new Error('kubectl was not found'))
    await pollKube(s, { force: true })
    expect(kubeOf(s).items).toEqual([])
    expect(kubeOf(s).error).toContain('kubectl')
  })
})

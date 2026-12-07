// A quick action that asks a question runs again with the answer: the round that only asked is not kept among the
// results, a cancelled question is, and the cyberdog: commands of the output run.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ASK = 'echo "cyberdog:buttons TARGET|Where?|Staging=staging|Production=production"'
const runs: Array<Record<string, string>> = []
let answer: Record<string, string> | null = null
const toasts: string[] = []

vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    invoke: async (channel: string, _connection: string, _script: string, vars: Record<string, string>) => {
      if (channel !== 'action:run') return null
      runs.push(vars)
      const out = vars.TARGET
        ? `Deploying to ${vars.TARGET}\ncyberdog:notify Deployed`
        : 'cyberdog:buttons TARGET|Where?|A=a'
      return { code: 0, out, ms: 5 }
    },
  },
}))
vi.mock('../../../src/renderer/src/ui/dialogs/dialogs', () => ({ openDialog: async () => answer }))
vi.mock('../../../src/renderer/src/ui/dialogs/ask', () => ({ confirmChoice: async () => true }))
vi.mock('../../../src/renderer/src/ui/dialogs/form', () => ({ formDialog: async () => ({}) }))
vi.mock('../../../src/renderer/src/features/notifications/notify', () => ({ notifyDone: () => {} }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({ toast: (text: string) => toasts.push(text) }))
vi.mock('../../../src/renderer/src/features/explorer/connection', () => ({ connectionId: async () => 'conn-1' }))
vi.mock('../../../src/renderer/src/features/explorer/file-operations', () => ({}))
vi.mock('../../../src/renderer/src/features/explorer/pane', () => ({}))
vi.mock('../../../src/renderer/src/features/server-tab/open-server', () => ({ sessions: [] }))
vi.mock('../../../src/renderer/src/features/server-views', () => ({ openPanel: () => {} }))
vi.mock('../../../src/renderer/src/features/terminal', () => ({}))
vi.mock('../../../src/renderer/src/features/servers/server-labels', () => ({ isShell: () => true }))
vi.mock('../../../src/renderer/src/features/actions/launch', () => ({ actionFor: () => true }))
vi.mock('../../../src/renderer/src/features/actions/ActionFormDialog.vue', () => ({ default: {} }))

const { actionsViewOf, runAction } = await import('../../../src/renderer/src/features/actions/action-run')

const action = { id: 'deploy', name: 'Deploy', script: ASK }
const session = () => ({ server: { id: 'web', name: 'prod-web-01' }, connection: {}, panes: [] }) as never

describe('runAction', () => {
  beforeEach(() => {
    runs.length = 0
    toasts.length = 0
  })

  it('runs again with the answer and keeps only the round that did something', async () => {
    answer = { TARGET: 'production' }
    const s = session()
    await runAction(s, action as never)
    expect(runs).toEqual([{}, { TARGET: 'production' }])
    const results = actionsViewOf(s).results
    expect(results.map(result => [result.name, result.out])).toEqual([
      ['Deploy · TARGET=production', 'Deploying to production\ncyberdog:notify Deployed'],
    ])
    expect(toasts).toEqual(['Deployed'])
  })

  it('keeps the question when it is cancelled, with a word saying so', async () => {
    answer = null
    const s = session()
    await runAction(s, action as never)
    expect(runs).toEqual([{}])
    const results = actionsViewOf(s).results
    expect(results).toHaveLength(1)
    expect(results[0]?.name).toBe('Deploy')
    expect(results[0]?.out).toBeTruthy()
  })
})

import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/renderer/src/i18n', () => ({ t: (key: string) => key }))

const { fittingTabs, tabLabel } = await import('../../../src/renderer/src/features/editor/editor-tabs')
const { statusLevel } = await import('../../../src/renderer/src/features/editor/config-profile')

describe('editor tabs', () => {
  it('names a file by its folder when another open file has the same name', () => {
    const a = { name: 'nginx.conf', path: '/etc/nginx/nginx.conf' }
    const b = { name: 'nginx.conf', path: '/srv/site/nginx.conf' }
    const c = { name: 'hosts', path: '/etc/hosts' }
    expect(tabLabel(c, [a, b, c])).toBe('hosts')
    expect(tabLabel(b, [a, b, c])).toBe('nginx.conf — site')
  })

  it('keeps the current tab, then the others while they fit', () => {
    expect([...fittingTabs([100, 100, 100, 100], 250, 3)]).toEqual([3, 0])
    expect([...fittingTabs([50, 50], 400, 0)]).toEqual([0, 1])
  })
})

describe('configuration status', () => {
  it('reads the state of the service', () => {
    expect(statusLevel(null)).toBe('idle')
    expect(statusLevel({ unit: 'nginx.service', state: 'active' })).toBe('ok')
    expect(statusLevel({ unit: 'compose', state: '3/3' })).toBe('ok')
    expect(statusLevel({ unit: 'compose', state: '0/3' })).toBe('crit')
    expect(statusLevel({ unit: 'nginx.service', state: 'failed' })).toBe('crit')
    expect(statusLevel({ unit: 'compose', state: '1/3' })).toBe('warn')
  })
})

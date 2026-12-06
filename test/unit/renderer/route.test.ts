import { describe, expect, it } from 'vitest'
import { canBeBastion, routeChain } from '../../../src/renderer/src/features/server-editor/route'

const at = <T>(list: T[], index: number): T => {
  const item = list[index]
  if (item === undefined) throw new Error('no item ' + index)
  return item
}
const direct = (id: string) => ({ id, networkAccess: { mode: 'direct' } })
const via = (id: string, bastionId: string) => ({ id, networkAccess: { mode: 'bastion', bastionId } })

describe('routeChain', () => {
  it('lists the bastions from the first one dialed', () => {
    const servers = [direct('a'), via('b', 'a'), via('c', 'b')]
    expect(routeChain(at(servers, 2), servers)?.map(s => s.id)).toEqual(['a', 'b'])
  })

  it('is empty for a direct server', () => {
    expect(routeChain(direct('a'), [direct('a')])).toEqual([])
  })

  it('is null when a bastion is missing or the route loops', () => {
    expect(routeChain(via('a', 'gone'), [via('a', 'gone')])).toBeNull()
    const loop = [via('a', 'b'), via('b', 'a')]
    expect(routeChain(at(loop, 0), loop)).toBeNull()
  })
})

describe('canBeBastion', () => {
  it('refuses a route that would go through the server itself', () => {
    const servers = [direct('a'), via('b', 'a')]
    expect(canBeBastion(at(servers, 1), { id: 'a' }, servers, false)).toBe(false)
    expect(canBeBastion(at(servers, 1), { id: 'x' }, servers, false)).toBe(true)
  })

  it('only offers direct servers in a team', () => {
    const servers = [direct('a'), via('b', 'a')]
    expect(canBeBastion(at(servers, 1), { id: 'x' }, servers, true)).toBe(false)
  })
})

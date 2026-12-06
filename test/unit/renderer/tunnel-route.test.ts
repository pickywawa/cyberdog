import type { TunnelDef, TunnelStatus } from '@shared/workspace/types'
import { describe, expect, it } from 'vitest'
import {
  isLoopback,
  tunnelAddress,
  tunnelDraft,
  tunnelFields,
  tunnelRoute,
} from '../../../src/renderer/src/features/tunnels/tunnel-route'

const t = (key: string): string => key

const local: TunnelDef = {
  id: 'a',
  serverId: 's',
  type: 'local',
  name: 'db',
  bindHost: '127.0.0.1',
  bindPort: 0,
  destHost: 'db.internal',
  destPort: 5432,
  auto: false,
}
const active: TunnelStatus = { id: 'a', serverId: 's', state: 'active', error: null, connections: 2, boundPort: 61000 }

describe('tunnel route', () => {
  it('reads the route of each type', () => {
    expect(tunnelRoute(local)).toBe('127.0.0.1:0 → db.internal:5432')
    expect(tunnelRoute(local, active)).toBe('127.0.0.1:61000 → db.internal:5432')
    expect(tunnelRoute({ ...local, type: 'remote', bindHost: '::1', bindPort: 8080 })).toBe(
      '[::1]:8080 ⇠ db.internal:5432',
    )
    expect(tunnelRoute({ ...local, type: 'dynamic', bindPort: 1080 })).toBe('SOCKS5 · 127.0.0.1:1080')
  })

  it('gives the address a client uses', () => {
    expect(tunnelAddress({ ...local, bindHost: '0.0.0.0' }, active)).toBe('127.0.0.1:61000')
    expect(tunnelAddress({ ...local, type: 'dynamic' }, active)).toBe('socks5://127.0.0.1:61000')
  })

  it('knows the loopback addresses', () => {
    expect(isLoopback(' localhost ')).toBe(true)
    expect(isLoopback('0.0.0.0')).toBe(false)
  })
})

describe('tunnel form', () => {
  const valuesOf = (def: TunnelDef) =>
    Object.fromEntries(tunnelFields(def, 'local', t).map(field => [field.name, field.value ?? ''])) as Record<
      string,
      string | boolean
    >

  it('saves a local tunnel from its fields', () => {
    expect(tunnelDraft(valuesOf(local), 's', 'a')).toEqual({
      id: 'a',
      serverId: 's',
      type: 'local',
      name: 'db',
      auto: false,
      bindHost: '127.0.0.1',
      bindPort: '0',
      destHost: 'db.internal',
      destPort: '5432',
    })
  })

  it('reads the server side fields of a remote tunnel', () => {
    const remote: TunnelDef = { ...local, type: 'remote', bindHost: 'localhost', bindPort: 8080, destPort: 3000 }
    expect(tunnelDraft(valuesOf(remote), 's', 'a')).toMatchObject({
      bindHost: 'localhost',
      bindPort: '8080',
      destHost: 'db.internal',
      destPort: '3000',
    })
  })

  it('has no destination for a dynamic tunnel', () => {
    expect(tunnelDraft(valuesOf({ ...local, type: 'dynamic' }), 's')).not.toHaveProperty('destHost')
  })
})

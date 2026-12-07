// The configuration hooks of the bastions: an exported server brings the bastions it goes through, never their
// secrets, and an imported one points to the new identifiers of its bastions.
import { describe, expect, it } from 'vitest'
import { createConfigHooks } from '../../../src/main/features/workspace/bastions/config'

const via = (bastionId: string) => ({ version: 1, mode: 'bastion', bastionId })
const server = (id: string, extra: object = {}) => ({ id, name: id, host: id + '.test', port: 22, user: 'u', ...extra })
const jump = server('jump', { pass: 'DO_NOT_EXPORT' })
const target = server('target', { networkAccess: via('jump') })
const input = (servers: object[]) => ({ groups: [], servers, actions: [], paths: [] })

type Hooks = ReturnType<typeof createConfigHooks>
type Out = { servers: Array<{ id: string; networkAccess?: { bastionId: string } }> }
const finalize = (hooks: Hooks, out: Out, before: object[], ids: Array<[string, string]>) =>
  hooks.finalizeImport(out as never, { servers: before } as never, new Map(ids), { servers: [] } as never)

describe('bastion configuration hooks', () => {
  it('exports the bastion with the server, in a version 2 bundle without its password', () => {
    const hooks = createConfigHooks(() => [jump, target] as never)
    const data = hooks.prepareExport(input([target]) as never)
    expect(data.servers).toHaveLength(2)
    const options = hooks.bundleOptions(data)
    expect(options.version).toBe(2)
    expect(JSON.stringify(options.transformItem('servers', { id: jump.id }, jump as never))).not.toContain(
      'DO_NOT_EXPORT',
    )
  })

  it('refuses to export a server whose bastion is missing', () => {
    const hooks = createConfigHooks(() => [jump, target] as never)
    const orphan = { ...target, networkAccess: via('absent') }
    expect(() => hooks.prepareExport(input([orphan]) as never)).toThrow(/export_dependency/)
  })

  it('points an imported server to the new identifier of its bastion', () => {
    const hooks = createConfigHooks(() => [jump, target] as never)
    const out: Out = {
      servers: [
        { ...target, id: 'new-target', networkAccess: undefined },
        { ...jump, id: 'new-jump' },
      ],
    }
    finalize(
      hooks,
      out,
      [target, jump],
      [
        ['target', 'new-target'],
        ['jump', 'new-jump'],
      ],
    )
    expect(out.servers[0]?.networkAccess?.bastionId).toBe('new-jump')
  })

  it('exports and remaps a chain of two bastions', () => {
    const edge = server('edge')
    const middle = server('jump', { networkAccess: via('edge') })
    const hooks = createConfigHooks(() => [edge, middle, target] as never)
    const data = hooks.prepareExport(input([target]) as never)
    expect(data.servers.map(s => s.id).sort()).toEqual(['edge', 'jump', 'target'])
    const out: Out = {
      servers: [
        { ...target, id: 't2', networkAccess: undefined },
        { ...middle, id: 'j2', networkAccess: undefined },
        { ...edge, id: 'e2' },
      ],
    }
    finalize(
      hooks,
      out,
      [target, middle, edge],
      [
        ['target', 't2'],
        ['jump', 'j2'],
        ['edge', 'e2'],
      ],
    )
    expect(out.servers[0]?.networkAccess?.bastionId).toBe('j2')
    expect(out.servers[1]?.networkAccess?.bastionId).toBe('e2')
  })
})

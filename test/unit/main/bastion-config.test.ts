// @ts-nocheck -- ported JavaScript scenario: its bundles are loose objects
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createConfigHooks } from '../../../src/main/features/workspace/bastions/config'

test('route bundle hooks include dependencies, refuse missing dependencies and remap references', () => {
  const b = { id: 'jump', name: 'Jump', host: 'jump.test', port: 22, user: 'j', pass: 'DO_NOT_EXPORT' },
    t = {
      id: 'target',
      name: 'Target',
      host: 'private.test',
      port: 22,
      user: 't',
      networkAccess: { version: 1, mode: 'bastion', bastionId: 'jump' },
    },
    hooks = createConfigHooks(() => [b, t]),
    input = { groups: [], servers: [t], actions: [], paths: [] }
  const data = hooks.prepareExport(input)
  assert.equal(data.servers.length, 2)
  const opts = hooks.bundleOptions(data)
  assert.equal(opts.version, 2)
  assert(!JSON.stringify(opts.transformItem('servers', { id: b.id }, b)).includes('DO_NOT_EXPORT'))
  const out = {
      servers: [
        { ...t, id: 'new-target', networkAccess: undefined },
        { ...b, id: 'new-jump' },
      ],
    },
    ids = new Map([
      ['target', 'new-target'],
      ['jump', 'new-jump'],
    ])
  hooks.finalizeImport(out, { servers: [t, b] }, ids, { servers: [] })
  assert.equal(out.servers[0].networkAccess.bastionId, 'new-jump')
  assert.throws(
    () =>
      hooks.prepareExport({
        ...input,
        servers: [{ ...t, networkAccess: { version: 1, mode: 'bastion', bastionId: 'absent' } }],
      }),
    /export_dependency/,
  )
})
test('exporting a server routed through two bastions includes the whole chain', () => {
  const edge = { id: 'edge', name: 'Edge', host: 'edge.test', port: 22, user: 'e' },
    jump = {
      id: 'jump',
      name: 'Jump',
      host: 'jump.test',
      port: 22,
      user: 'j',
      networkAccess: { version: 1, mode: 'bastion', bastionId: 'edge' },
    },
    t = {
      id: 'target',
      name: 'Target',
      host: 'private.test',
      port: 22,
      user: 't',
      networkAccess: { version: 1, mode: 'bastion', bastionId: 'jump' },
    }
  const hooks = createConfigHooks(() => [edge, jump, t]),
    data = hooks.prepareExport({ groups: [], servers: [t], actions: [], paths: [] })
  assert.deepEqual(data.servers.map(s => s.id).sort(), ['edge', 'jump', 'target'])
  const out = {
      servers: [
        { ...t, id: 't2', networkAccess: undefined },
        { ...jump, id: 'j2', networkAccess: undefined },
        { ...edge, id: 'e2' },
      ],
    },
    ids = new Map([
      ['target', 't2'],
      ['jump', 'j2'],
      ['edge', 'e2'],
    ])
  hooks.finalizeImport(out, { servers: [t, jump, edge] }, ids, { servers: [] })
  assert.equal(out.servers[0].networkAccess.bastionId, 'j2')
  assert.equal(out.servers[1].networkAccess.bastionId, 'e2')
})

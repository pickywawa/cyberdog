// A configuration ZIP with routed servers, written then read back: the bastion comes with its server, without its
// password, and the import gives both new identifiers that still match.
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from '../../../src/main/features/config-transfer/config-transfer'
import { createConfigHooks } from '../../../src/main/features/workspace/bastions/config'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'route-bundle-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const jump = { id: 'jump', name: 'Jump', host: 'jump.test', port: 22, user: 'j', pass: 'DO_NOT_EXPORT' }
const target = {
  id: 'target',
  name: 'Target',
  host: 'private.test',
  port: 22,
  user: 't',
  networkAccess: { version: 1, mode: 'bastion', bastionId: 'jump' },
}
const hooks = createConfigHooks(() => [jump, target] as never)
const input = { groups: [], servers: [target], actions: [], paths: [] }
const empty = () => ({ groups: [], servers: [], actions: [], paths: [] })
const file = path.join(dir, 'routes.zip')

type Server = { id: string; host: string; networkAccess?: { bastionId: string } }

describe('configuration bundle with bastions', () => {
  const data = hooks.prepareExport(input as never)
  core.writeBundle(data as never, file, hooks.bundleOptions(data) as never)

  it('includes the bastion of the exported server', () => {
    expect(data.servers).toHaveLength(2)
  })

  it('cannot be read without the bastion hooks (an older version)', () => {
    expect(() => core.readBundle(file)).toThrow(/Unsupported/)
  })

  it('never holds the password of the bastion', () => {
    expect(JSON.stringify(core.readBundle(file, hooks.readBundleOptions() as never))).not.toContain('DO_NOT_EXPORT')
  })

  it('gives the imported servers new identifiers that still point to each other', () => {
    const incoming = core.readBundle(file, hooks.readBundleOptions() as never)
    const result = core.merge(empty(), incoming, hooks.finalizeImport as never)
    const servers = result.data.servers as unknown as Server[]
    const importedTarget = servers.find(s => s.host === target.host)
    const importedJump = servers.find(s => s.host === jump.host)
    expect(importedJump?.id).not.toBe(jump.id)
    expect(importedTarget?.networkAccess?.bastionId).toBe(importedJump?.id)
  })

  it('refuses an export whose bastion is missing, and an import that would collide', () => {
    const orphan = { ...target, networkAccess: { version: 1, mode: 'bastion', bastionId: 'missing' } }
    expect(() => hooks.prepareExport({ ...input, servers: [orphan] } as never)).toThrow(/export_dependency/)
    const incoming = core.readBundle(file, hooks.readBundleOptions() as never)
    const existing = { ...empty(), servers: [{ ...target, id: 'existing', networkAccess: undefined }] }
    expect(() => core.merge(existing as never, incoming, hooks.finalizeImport as never)).toThrow(/import_conflict/)
  })
})

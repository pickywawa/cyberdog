// The server editor beyond SSH: the fields of each storage type, which are shown, what is saved under which name,
// and the summary beside the form.
import { describe, expect, it } from 'vitest'
import { computed, ref } from 'vue'
import { initialState, type EditorInput } from '../../../src/renderer/src/features/server-editor/editor-state'
import {
  SERVER_TYPES,
  storageFieldShown,
  storageFields,
  storagePayload,
} from '../../../src/renderer/src/features/server-editor/storage-fields'
import { useSummary } from '../../../src/renderer/src/features/server-editor/use-summary'

const fields = storageFields({}, '(saved)')
const shown = (type: string, extra: Record<string, unknown> = {}) =>
  fields.filter(field => storageFieldShown(field, { type, ...extra })).map(field => field.map ?? field.name)

describe('storage fields', () => {
  it('gives every non-SSH type its own fields, and SSH none', () => {
    for (const [type] of SERVER_TYPES) {
      if (type === 'ssh') expect(shown(type)).toEqual([])
      else expect(shown(type).length, type).toBeGreaterThan(0)
    }
    expect(shown('ftp')).toEqual(expect.arrayContaining(['host', 'port', 'security', 'user', 'pass']))
  })

  it('field names are unique, so two types never share a value', () => {
    const names = fields.map(field => field.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('shows the placeholder of a saved secret instead of the secret', () => {
    const saved = storageFields({ type: 'ftp', host: 'ftp.example.com', hasPass: true }, '(saved)')
    const pass = saved.find(field => field.name === 'ftppass')
    expect(pass).toMatchObject({ type: 'password', placeholder: '(saved)' })
    expect(pass).not.toHaveProperty('value')
    expect(saved.find(field => field.name === 'ftphost')?.value).toBe('ftp.example.com')
  })

  it('saves the shown fields under their saved name and drops the rest', () => {
    const values = {
      type: 'ftp',
      name: 'Files',
      ftphost: 'ftp.example.com',
      ftpport: '2121',
      host: 'ssh-host',
      s3bucket: 'x',
    }
    const payload = storagePayload(values, fields)
    expect(payload).toMatchObject({ type: 'ftp', name: 'Files', host: 'ftp.example.com', port: '2121' })
    expect(payload).not.toHaveProperty('ftphost')
    expect(payload).not.toHaveProperty('s3bucket')
    expect(payload).not.toHaveProperty('bucket')
  })

  it('keeps the SSH address of an SSH server', () => {
    const payload = storagePayload({ type: 'ssh', host: 'web.example.com', port: '22', user: 'root' }, fields)
    expect(payload).toEqual({ type: 'ssh', host: 'web.example.com', port: '22', user: 'root' })
  })
})

describe('summary', () => {
  const input: EditorInput = { server: null, duplicate: false, seedTeamId: '' }
  const parts = (bastion: { name: string } | null = null) =>
    ({
      keys: { chosen: ref(null) },
      network: { bastion: computed(() => bastion) },
      scope: { signedIn: ref(false), name: ref('') },
    }) as never
  const rows = (state: ReturnType<typeof initialState>, p = parts()) =>
    Object.fromEntries(useSummary(state, fields, p).value.map(row => [row.key, row.value]))

  it('shows an SSH server with its port, login and network', () => {
    const state = initialState(input, fields, {}, name => name)
    Object.assign(state, { name: ' Web ', host: 'web.example.com', port: '2222', user: '' })
    const summary = rows(state)
    expect(summary.name).toBe('Web')
    expect(summary.host).toBe('web.example.com : 2222')
    expect(summary.user).toBe('—')
    expect(summary).toHaveProperty('auth')
    expect(summary).not.toHaveProperty('location')
  })

  it('names the bastion an SSH server goes through', () => {
    const state = initialState(input, fields, {}, name => name)
    state.mode = 'bastion'
    expect(rows(state, parts({ name: 'Jump' })).network).toContain('Jump')
  })

  it('reads the address of a storage from its own fields', () => {
    const state = initialState(input, fields, {}, name => name)
    state.type = 'ftp'
    Object.assign(state.storage, { ftphost: 'ftp.example.com', ftpport: '21', ftpuser: 'anon' })
    const summary = rows(state)
    expect(summary.host).toBe('ftp.example.com : 21')
    expect(summary.user).toBe('anon')
    expect(summary).not.toHaveProperty('auth')
  })
})

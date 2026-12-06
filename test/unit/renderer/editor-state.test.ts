import type { PublicServer } from '@shared/servers/types'
import { describe, expect, it } from 'vitest'
import {
  editorDraft,
  initialState,
  mergeTags,
  type EditorInput,
} from '../../../src/renderer/src/features/server-editor/editor-state'
import type { StorageField } from '../../../src/renderer/src/features/server-editor/storage-fields'

const FTP_HOST: StorageField = { name: 'ftphost', map: 'host', label: 'Host', types: ['ftp'] }
const copyName = (name: string) => name + ' (copy)'

const input = (server: Partial<PublicServer> | null, duplicate = false): EditorInput => ({
  server: server as PublicServer | null,
  duplicate,
  seedTeamId: '',
})

describe('editorDraft', () => {
  it('keeps a saved password when it was not changed', () => {
    const edited = input({ id: 's1', name: 'Prod', host: 'h', port: 22, user: 'u', hasPass: true })
    const state = initialState(edited, [], {}, copyName)
    const draft = editorDraft(edited, state, [])
    expect(draft).toMatchObject({ id: 's1', name: 'Prod', host: 'h', port: '22', user: 'u' })
    expect(draft).not.toHaveProperty('pass')
  })

  it('names a duplicate as a copy and saves it as a new server', () => {
    const copy = input({ id: 's1', name: 'Prod', host: 'h', port: 22 }, true)
    const draft = editorDraft(copy, initialState(copy, [], {}, copyName), [])
    expect(draft).toMatchObject({ id: undefined, copyFrom: 's1', name: 'Prod (copy)' })
  })

  it('sends the fields of another type under their saved name', () => {
    const fresh = input(null)
    const state = { ...initialState(fresh, [FTP_HOST], {}, copyName), type: 'ftp', host: 'ignored' }
    state.storage.ftphost = 'ftp.example.com'
    const draft = editorDraft(fresh, state, [FTP_HOST])
    expect(draft.host).toBe('ftp.example.com')
    expect(draft).not.toHaveProperty('ftphost')
  })

  it('routes through the chosen bastion', () => {
    const fresh = input(null)
    const state = { ...initialState(fresh, [], {}, copyName), mode: 'bastion' as const, bastionId: 'b1' }
    expect(editorDraft(fresh, state, []).networkAccess).toEqual({ version: 1, mode: 'bastion', bastionId: 'b1' })
  })
})

describe('mergeTags', () => {
  it('adds the typed tags once', () => {
    expect(mergeTags(['prod'], 'web, prod ,db')).toEqual(['prod', 'web', 'db'])
  })

  it('refuses tags that are too long', () => {
    expect(mergeTags([], 'x'.repeat(65))).toBeNull()
  })
})

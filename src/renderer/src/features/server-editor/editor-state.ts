// What the server editor edits, and the payload of servers:save built from it.
import type { LaunchPreferences } from '@shared/settings/types'
import type { PublicServer, ServerDraft } from '@shared/servers/types'
import type { FieldValue } from '../../ui/dialogs/form'
import { storagePayload, type StorageField } from './storage-fields'

/** A key the user picked (or the one saved with the server). */
export const STORED_KEY = '__stored__'

export interface EditorInput {
  /** the server edited, or the model of a duplicate; null for a new server */
  server: PublicServer | null
  duplicate: boolean
  /** the location of a new server (a bastion added from another server's editor) */
  seedTeamId: string
}

export interface EditorState {
  type: string
  teamId: string
  name: string
  group: string
  host: string
  port: string
  user: string
  pass: string
  /** a password is saved and not being changed */
  passLocked: boolean
  authMode: 'password' | 'key'
  key: string
  syncCredentials: boolean
  mode: 'direct' | 'bastion'
  bastionId: string
  website: string
  downloadDir: string
  tags: string[]
  tagInput: string
  storage: Record<string, FieldValue>
  launch: LaunchPreferences
}

export const isEditing = (input: EditorInput): boolean => !!input.server && !input.duplicate

function initialKey(server: Partial<PublicServer>): string {
  if (server.key) return server.key
  return (server.hasSyncedCredential || server.hasStoredKey) && server.authMode === 'key' ? STORED_KEY : ''
}

type Server = Partial<PublicServer>

const addressOf = (s: Server) => ({
  type: s.type ?? 'ssh',
  teamId: s.teamId ?? '',
  group: s.group ?? '',
  host: s.host ?? '',
  port: String(s.port || 22),
  user: s.user ?? '',
})

const credentialsOf = (s: Server, shared: boolean) => ({
  pass: s.hasPass ? '••••••••' : '',
  passLocked: !!s.hasPass,
  authMode: s.authMode ?? (s.key ? ('key' as const) : ('password' as const)),
  key: initialKey(s),
  syncCredentials: shared ? !!s.hasSyncedCredential : true,
})

const routeOf = (s: Server) => ({
  mode: s.networkAccess?.mode === 'bastion' ? ('bastion' as const) : ('direct' as const),
  bastionId: String(s.networkAccess?.bastionId ?? ''),
})

const optionsOf = (s: Server) => ({
  website: s.website ?? '',
  downloadDir: s.downloadDir ?? '',
  tags: [...(s.tags ?? [])],
  tagInput: '',
})

export function initialState(
  input: EditorInput,
  fields: StorageField[],
  launch: Partial<LaunchPreferences>,
  copyName: (name: string) => string,
): EditorState {
  const s: Server = input.server ?? { teamId: input.seedTeamId }
  const name = input.duplicate && s.name ? copyName(s.name) : (s.name ?? '')
  return {
    ...addressOf(s),
    name,
    ...credentialsOf(s, isEditing(input) && !!s.teamId),
    ...routeOf(s),
    ...optionsOf(s),
    storage: Object.fromEntries(fields.map(f => [f.name, f.type === 'checkbox' ? !!f.value : String(f.value ?? '')])),
    launch: {
      autoTerminal: !!launch.autoTerminal,
      startAction: launch.startAction ?? '',
      termAction: launch.termAction ?? '',
      termLog: !!launch.termLog,
      agentForward: !!launch.agentForward,
    },
  }
}

/** The tags typed in the field, added to the chips: at most 30, of 64 characters each (null when over). */
export function mergeTags(tags: string[], typed: string): string[] | null {
  const incoming = typed
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)
  const next = [...new Set([...tags, ...incoming])]
  return next.length > 30 || next.some(tag => tag.length > 64) ? null : next
}

/** The payload of servers:save (and of the connection test). */
const identity = (input: EditorInput) => ({
  id: isEditing(input) ? input.server?.id : undefined,
  copyFrom: input.duplicate ? input.server?.id : undefined,
})

export function editorDraft(input: EditorInput, state: EditorState, fields: StorageField[]): ServerDraft {
  const values = {
    type: state.type,
    teamId: state.teamId,
    name: state.name,
    group: state.group,
    host: state.host,
    port: state.port,
    user: state.user,
    pass: state.pass,
    website: state.website,
    downloadDir: state.downloadDir,
    ...state.storage,
  }
  const draft: ServerDraft = {
    ...identity(input),
    ...storagePayload(values, fields),
    tags: mergeTags(state.tags, state.tagInput) ?? state.tags,
    networkAccess:
      state.mode === 'bastion'
        ? { version: 1, mode: 'bastion', bastionId: state.bastionId }
        : { version: 1, mode: 'direct' },
    authMode: state.authMode,
    syncCredentials: !!state.teamId && state.syncCredentials,
  }
  if (draft.type === 'ssh' && (state.passLocked || state.authMode === 'key')) Reflect.deleteProperty(draft, 'pass')
  if (state.authMode === 'key' && state.key && !state.key.startsWith('__')) draft.key = state.key
  return draft
}

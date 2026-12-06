// Saving a server from the form: validation, storage fields, credentials (encrypted), duplication.
import crypto from 'node:crypto'
import type { PublicServer, ServerDraft, StoredServer } from '@shared/servers/types'
import serverType from '../../../shared/servers/server-type'
import type { AppContext } from '../../core/app-context'
import { encryptSecret } from '../../core/secrets'
import localSshKeys from '../keys/local-ssh-keys'
import serverOptionsModule from './server-options'

type StorageFields = Partial<StoredServer> & { type: string; host: string } & Record<string, unknown>

const DRIVES = ['dropbox', 'onedrive', 'gdrive']
const AZURE = ['azure', 'azurefiles']
/** types whose secondary secret is a token (S3 session token, Google client secret) */
const TOKEN_TYPES = ['s3', 'gdrive']

const storageFieldsOf = (form: ServerDraft): StorageFields | null =>
  (serverType as unknown as { storageFields(d: unknown): StorageFields | null }).storageFields(form)

/** The form being saved: the server it edits (prev) and the one it duplicates (source). */
interface SavedForm {
  draft: ServerDraft
  prev: StoredServer | undefined
  source: StoredServer | undefined
  storage: StorageFields | null
}

const presetRegion = (preset: string | undefined): string => {
  const presets = serverType.S3_PRESETS as Record<string, { region?: string }>
  return presets[preset || '']?.region || 'us-east-1'
}

/** The endpoint was the one derived from the previous preset and region. */
function followedPresetUrl(form: ServerDraft, prev: StoredServer): boolean {
  const derivedUrl = storageFieldsOf({ type: 's3', preset: prev.preset, region: prev.region })?.url
  return form.url === prev.url && form.url === derivedUrl
}

/** The region was the default region of the previous preset, and the preset changed. */
function followedPresetRegion(form: ServerDraft, prev: StoredServer): boolean {
  const presetChanged = (form.preset || '') !== (prev.preset || '')
  return presetChanged && form.region === prev.region && form.region === presetRegion(prev.preset)
}

/** An endpoint or region that only followed the previous preset must follow the new one. */
function followPreset(draft: ServerDraft, prev: StoredServer | undefined): ServerDraft {
  const form: ServerDraft = { ...draft, type: draft.type || prev?.type }
  if (form.type !== 's3' || prev?.type !== 's3') return form
  if (followedPresetUrl(form, prev)) form.url = ''
  if (followedPresetRegion(form, prev)) form.region = ''
  return form
}

/** Types that need no login: an S3 profile, Entra ID without an account, cloud drives, SMB. */
function needsNoLogin(storage: StorageFields | null, user: string | undefined): boolean {
  if (!storage) return false
  if (storage.type === 's3' && storage.profile) return true
  if (AZURE.includes(storage.type) && storage.azureAuth === 'entra' && !user) return true
  return [...DRIVES, 'smb'].includes(storage.type)
}

function checkPort(draft: ServerDraft): void {
  const port = Number(draft.port ?? 22)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('invalid_server')
}

export class ServerEditor {
  constructor(private readonly ctx: AppContext) {}

  private get servers(): StoredServer[] {
    return this.ctx.config.servers
  }

  async save(draft: ServerDraft): Promise<PublicServer[]> {
    const { extension } = this.ctx
    if (extension.handlesServerData(draft)) return extension.saveServer(draft)
    if (draft.authMode !== undefined && !['password', 'key'].includes(draft.authMode)) throw Error('invalid_auth_mode')
    if (draft.key) localSshKeys.readPrivateKey(draft.key)
    const prev = this.servers.find(s => s.id === (draft.id || draft.copyFrom))
    const options = serverOptionsModule.serverOptions(draft, prev)
    const networkAccess = await extension.validateServer?.(draft)
    const storage = storageFieldsOf(followPreset(draft, prev))
    const server = this.fill(draft, storage, options)
    if (networkAccess !== undefined) server.networkAccess = networkAccess
    const source = draft.copyFrom ? this.servers.find(s => s.id === draft.copyFrom) : undefined
    this.applyCredentials(server, { draft, prev, source, storage })
    this.ctx.config.persistServers()
    return this.ctx.servers.list()
  }

  /** The address and the login the form must give. */
  private identity(draft: ServerDraft, storage: StorageFields | null): { host: string; user: string | undefined } {
    const host = storage ? storage.host : draft.host?.trim()
    const user = draft.user?.trim()
    if (!host || (!user && !needsNoLogin(storage, user)))
      throw new Error(this.ctx.t(storage ? 'err.url_user_required' : 'err.host_user_required'))
    if (!storage) checkPort(draft)
    return { host, user }
  }

  /** The saved server being edited, or a new one. */
  private serverFor(id: string | undefined): StoredServer {
    const existing = this.servers.find(s => s.id === id)
    if (existing) return existing
    const server: StoredServer = { id: crypto.randomUUID(), name: '', host: '', port: 22 }
    this.servers.push(server)
    return server
  }

  /** The identity and connection fields of the saved server (a new one gets an id). */
  private fill(draft: ServerDraft, storage: StorageFields | null, options: object): StoredServer {
    const name = draft.name?.trim()
    const { host, user } = this.identity(draft, storage)
    const server = this.serverFor(draft.id)
    Object.assign(
      server,
      options,
      { name: name || host, host, port: +(draft.port ?? 0) || 22, user, fp: undefined },
      storage,
    )
    if ('group' in draft) this.applyGroup(server, draft.group)
    return server
  }

  private applyGroup(server: StoredServer, group: string | undefined): void {
    if (group && this.ctx.config.groups.some(g => g.id === group)) server.group = group
    else delete server.group
  }

  private applyCredentials(server: StoredServer, form: SavedForm): void {
    const { draft } = form
    this.forgetObsoleteSignIn(server, form)
    this.applyAuthMode(server, draft)
    const { source } = form
    if (source && !draft.pass) {
      if (draft.authMode !== 'key') server.pass = source.pass
      if (draft.authMode !== 'password' && !draft.key) server.key = source.key
    }
    this.applyToken(server, form)
    this.applyProxyPassword(server, form)
    if (draft.pass && draft.authMode !== 'key') server.pass = this.encrypt(draft.pass)
  }

  /** An account key must not become a client secret; another drive application means signing in again. */
  private forgetObsoleteSignIn(server: StoredServer, { draft, prev, storage }: SavedForm): void {
    if (!storage) return
    if (AZURE.includes(storage.type) && prev && (prev.azureAuth || 'key') !== storage.azureAuth && !draft.pass)
      delete server.pass
    if (DRIVES.includes(storage.type) && ((prev && (prev.clientId || '') !== storage.clientId) || draft.resetAuth))
      delete server.pass
  }

  private applyAuthMode(server: StoredServer, draft: ServerDraft): void {
    if (draft.authMode !== undefined) {
      server.authMode = draft.authMode
      if (server.authMode === 'password') {
        delete server.key
        delete server.keyData
      } else delete server.pass
    }
    if (draft.key && draft.authMode !== 'password') {
      server.key = draft.key
      delete server.keyData
    }
  }

  /** The S3 session token or the Google client secret: typed, cleared, or copied from a duplicated server. */
  private applyToken(server: StoredServer, { draft, source, storage }: SavedForm): void {
    if (!storage || !TOKEN_TYPES.includes(storage.type)) {
      delete server.token
      return
    }
    if (draft.token) server.token = this.encrypt(draft.token.trim())
    if (draft.clearToken) delete server.token
    if (source && !draft.token && !draft.clearToken) server.token = source.token
  }

  private applyProxyPassword(server: StoredServer, { draft, source, prev, storage }: SavedForm): void {
    if (!storage?.proxyType || storage.proxyType === 'none') {
      delete server.proxyPass
      return
    }
    if (draft.proxyPass) server.proxyPass = this.encrypt(draft.proxyPass.trim())
    else if (source && !prev?.proxyPass && source.proxyPass) server.proxyPass = source.proxyPass
    if (!storage.proxyUser) delete server.proxyPass
  }

  private encrypt(value: string): string {
    return encryptSecret(value, this.ctx.t('err.keychain'))
  }
}

// The workspace extension with a fake account: its channels, servers moving to and from a team, their secrets kept
// locally or shared, and shared groups. The vaults are the real ones, on a temporary folder.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, it } from 'vitest'
import { createExtension } from '../../../src/main/features/workspace/extension/create-extension'
import type { ExtensionDeps } from '../../../src/main/features/workspace/extension/workspace-state'
import type { AccountState, CloudAsset, CloudServer } from '../../../src/main/features/workspace/cloud/cloud-types'
import type { AssetDraft, StoredServer } from '../../../src/shared/servers/types'

/** a loose record: the fake account stores what the extension sends it */
type Row = Record<string, any>

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-private-bridge-'))
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }))

const handlers = new Map<string, unknown>()
const events: unknown[][] = []
let extension: ReturnType<typeof createExtension>
let onChange: (state: AccountState) => void
let cloudServers: CloudServer[] = []
let assets: CloudAsset[] = []
let saved = 0
let saveDenied = false
const cloudSecrets = new Map<string, Row>()
const localCredentials = new Map<string, Row>()
const state = (): AccountState => ({
  configured: true,
  pending: null,
  email: null,
  error: null,
  signedIn: true,
  userId: 'owner',
  personalSpaceId: 'personal',
  teams: [{ id: 'team', role: 'owner' }],
  servers: cloudServers,
  assets,
  invitations: [],
})

const cloud = {
  available: true,
  state,
  init: async () => state(),
  refresh: async () => state(),
  getServer: async (id: string): Promise<StoredServer> =>
    ({
      ...(cloudServers.find(s => s.id === id) as CloudServer),
      ...localCredentials.get(id),
      syncedCredential: cloudSecrets.get(id),
    }) as StoredServer,
  saveCredentials: (s: Row, patch: Row) => localCredentials.set(s.id, { ...localCredentials.get(s.id), ...patch }),
  getAsset: async (id: string) => assets.find(a => a.id === id),
  localAuth: () => ({}),
  hasPassword: () => false,
  localKey: () => undefined,
  previews: () => [],
  async saveServer(data: Row) {
    if (saveDenied) throw new Error('server_write_required')
    const id = data.id || 'shared-server'
    if (data.syncCredentials === false) cloudSecrets.delete(id)
    if (data.credentials) cloudSecrets.set(id, data.credentials)
    const { credentials: _credentials, ...metadata } = data
    cloudServers = [
      ...cloudServers.filter(s => s.id !== id),
      { ...metadata, id, hasSyncedCredential: cloudSecrets.has(id) } as CloudServer,
    ]
    onChange(state())
    return { serverId: id }
  },
  async saveAsset(data: Row) {
    assets = [{ ...data, id: 'shared-group' } as CloudAsset]
    onChange(state())
    return { serverId: 'shared-group' }
  },
  async action(action: string, payload: Row) {
    if (action === 'server_delete') cloudServers = cloudServers.filter(s => s.id !== payload.id)
    if (action === 'asset_delete') assets = assets.filter(a => a.id !== payload.id)
    onChange(state())
    return state()
  },
}

const core: ExtensionDeps = {
  readPrivateKey: () => ({ text: '-----BEGIN PRIVATE KEY-----\nfixture-key\n-----END PRIVATE KEY-----' }),
  serverOptions: (v: Row, f: Row = {}) => ({
    website: v.website ?? f.website ?? '',
    tags: v.tags ?? f.tags ?? [],
    downloadDir: v.downloadDir ?? f.downloadDir ?? '',
  }),
  servers: [{ id: 'local', name: 'Local', host: 'host', port: 22, user: 'user' }],
  groups: [],
  actions: [],
  savedPaths: [],
  conns: new Map(),
  pendingVaultClients: new Set<never>(),
  accountIPC: (name, fn) => handlers.set(name, fn),
  send: (...event) => events.push(event),
  t: key => key,
  persist: () => saved++,
  saveGroups: () => {},
  persistActions: () => {},
  writePaths: () => {},
  list: () => [...core.servers, ...(extension?.servers() || [])],
  allGroups: () => [...core.groups, ...(extension?.groups() || [])],
  allActions: () => core.actions,
  allPaths: () => core.savedPaths,
  ssh: {
    Client: class {
      end() {}
    },
    utils: {},
  },
  credentials: async () => ({}),
  host: {
    userData: directory,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value: string) => Buffer.from(value),
      decryptString: (value: Buffer) => value.toString(),
    },
    fetch: async () => {
      throw new Error('unexpected request')
    },
    onQuit: () => {},
    cloud: hook => {
      onChange = hook
      // the fake answers only what the extension calls
      return cloud as never
    },
  },
}

const shared = { id: 'shared-server', teamId: 'team', host: 'host', port: 22, user: 'user' }
/** a server of the team, as the core passes it when running an action */
const teamServer: StoredServer = { ...shared, name: 'Shared' }

it('registers the account and vault channels', () => {
  extension = createExtension(core)
  assert(extension.available)
  for (const channel of ['vaults:save', 'teams:action', 'account:sign-in', 'bastions:test'])
    assert(handlers.has(channel), channel)
})

it('moves a local server to a team and back', async () => {
  await extension.saveServer({ id: 'local', teamId: 'team', name: 'Moved', host: 'host', port: 22, user: 'user' })
  assert.equal(core.servers.length, 0)
  assert(saved)
  assert.equal(extension.servers().length, 1)
  assert.equal(extension.owns('shared-server'), true)
  const [moved] = extension.servers()
  await extension.updateServer(moved!, { group: null })
  assert.equal(extension.servers()[0]?.group, null)
  // @ts-expect-error -- a team's metadata is not the user's to change, whatever the caller sends
  await assert.rejects(async () => extension.updateServer(moved!, { name: 'x' }), /team_metadata_managed/)
  await extension.saveServer({ ...shared, teamId: '', name: 'Local again' })
  assert.equal(core.servers.length, 1)
  assert.equal(extension.servers().length, 0)
  assert.equal(events.filter(([channel]) => channel === 'teams:changed').length >= 2, true)
})

it('shares a secret with the team only when asked, keeping a local copy before removing it', async () => {
  const secret = { ...shared, name: 'Shared secret', authMode: 'password' as const }
  await extension.saveServer({ ...secret, id: undefined, pass: 'sync-password', syncCredentials: true })
  assert.equal(cloudSecrets.get('shared-server')?.password, 'sync-password')
  assert.equal(localCredentials.get('shared-server')?.pass, null)
  assert.equal((await extension.connectionAuth(await cloud.getServer('shared-server')))?.password, 'sync-password')
  saveDenied = true
  await assert.rejects(async () => extension.saveServer({ ...secret, syncCredentials: false }), /server_write_required/)
  assert.equal(cloudSecrets.get('shared-server')?.password, 'sync-password')
  const copy = Buffer.from(localCredentials.get('shared-server')?.pass, 'base64').toString()
  assert.equal(copy, 'sync-password', 'a local encrypted copy exists before deleting the cloud secret')
  saveDenied = false
  await extension.saveServer({ ...secret, syncCredentials: false })
  assert(!cloudSecrets.has('shared-server'))
  assert(localCredentials.get('shared-server')?.pass)
})

it('shares a key without listing it, and never forwards a secret to a new endpoint', async () => {
  await extension.saveServer({
    ...shared,
    name: 'Key',
    authMode: 'key' as const,
    key: '/fixture-key',
    syncCredentials: true,
  })
  assert.equal(cloudSecrets.get('shared-server')?.kind, 'key')
  assert.equal(localCredentials.get('shared-server')?.key, null)
  const auth = await extension.connectionAuth(await cloud.getServer('shared-server'))
  assert(auth?.privateKey?.toString().includes('fixture-key'))
  assert(!JSON.stringify(extension.servers()).includes('fixture-key'), 'secret key material is not exposed in the list')
  await extension.saveServer({
    ...shared,
    host: 'different-host',
    name: 'New',
    authMode: 'password' as const,
    syncCredentials: true,
  })
  assert(!cloudSecrets.has('shared-server'), 'changing the destination cannot silently forward a saved secret')
  assert.equal(localCredentials.get('shared-server')?.pass, null)
  await extension.removeServer('shared-server')
  assert.equal(extension.servers().length, 0)
  await assert.rejects(async () => extension.removeServer('unknown'), /access_denied/)
})

it('shares groups, keeps the user own view of them, and runs only the shared action it saw', async () => {
  assert.equal(await extension.routeAsset('groups', { name: 'Shared group', teamId: 'team' }), true)
  assert.equal(extension.groups()[0]?.name, 'Shared group')
  assert(extension.updateGroup('shared-group', { collapsed: true }))
  assert.equal(extension.groups()[0]?.collapsed, true)
  assert.equal(extension.updateGroup('unknown', { collapsed: true }), false)
  const local: AssetDraft = { id: 'shared-group', name: 'Local copy', teamId: null }
  assert.equal(await extension.routeAsset('groups', local), false, 'saved without a team: the core saves a copy')
  assert.equal(local.id, undefined)
  await extension.finishAssetMove(local)
  assert.equal(extension.groups().length, 0)
  assets = [{ id: 'act', kind: 'actions', teamId: 'team', script: 'uptime' }]
  assert.equal(await extension.resolveAction({ id: 'act', expectedScript: 'uptime' }, teamServer), 'uptime')
  await assert.rejects(() => extension.resolveAction({ id: 'act', expectedScript: 'rm' }, teamServer), /changed/)
  await assert.rejects(
    () => extension.resolveAction({ id: 'act', expectedScript: 'uptime' }, { ...teamServer, teamId: undefined }),
    /access_denied/,
  )
  assert.equal(await extension.deleteAsset('actions', 'unknown'), false)
})

// The enterprise vaults (TeamPass, Keeper, ManageEngine, Devolutions Server, Remote Desktop Manager) against fake
// APIs and command-line tools that check every request: listing, rotation, locks, authorization, and what never
// leaks (tokens, passwords, sessions, response bodies).
import { afterAll, beforeAll, describe, it, test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createVaults } from '../../../src/main/features/workspace/vaults/secret-vaults'
import { keeperFields, baseURL } from '../../../src/main/features/workspace/vaults/enterprise-vaults'
import type { SecretStorage } from '../../../src/main/features/workspace/sealed-file'

const GUID = '11111111-1111-4111-8111-111111111111',
  ENTRY = '22222222-2222-4222-8222-222222222222'
const safeStorage: SecretStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from(Buffer.from(s).map(x => x ^ 89)),
  decryptString: b => Buffer.from(b.map(x => x ^ 89)).toString(),
}

type Call = { url?: string; options?: RequestInit; file?: string; args?: string[]; env?: NodeJS.ProcessEnv }

function fixture(provider: string) {
  let password = 'fixture-secret',
    paid = true
  const calls: Call[] = [],
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-enterprise-unit-'))
  const config = {
    provider,
    name: provider,
    url: 'https://fixture.test/' + provider,
    token: 'fixture-token',
    folderIds: '1,2',
    applicationKey: GUID,
    remoteVaultId: GUID,
    dataSourceId: GUID,
    cliProfile: 'test',
    cliPath: path.join(directory, provider === 'keeper' ? 'ksm' : 'pwsh'),
  }
  const itemId =
    provider === 'teampass'
      ? '1'
      : provider === 'manageengine'
        ? '1:2'
        : provider === 'keeper'
          ? '-2345678901234567890123'
          : ENTRY
  const item = () => ({
    id: 1,
    id_tree: 1,
    label: 'Production',
    login: 'deploy',
    url: 'ssh://server.test:2222',
    pwd: password,
    inactif: 0,
    fields: [{ title: 'private_key', value: '' }],
  })
  const fetch = async (url: string, options: Record<string, any>) => {
    calls.push({ url, options })
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    const u = new URL(url),
      p = u.pathname
    if (provider === 'teampass') {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token')
      if (p.endsWith('/item/inFolders')) {
        assert.equal(u.searchParams.get('folders'), '1,2')
        return Response.json([item()])
      }
      if (p.endsWith('/item/get')) {
        assert.equal(u.searchParams.get('id'), '1')
        return Response.json([item()])
      }
    }
    if (provider === 'manageengine') {
      assert.equal(options.headers.AUTHTOKEN, 'fixture-token')
      const data = p.endsWith('/resources')
        ? [{ 'RESOURCE ID': '1', 'RESOURCE NAME': 'Production' }]
        : p.endsWith('/password')
          ? { PASSWORD: password }
          : { 'DNS NAME': 'server.test', 'ACCOUNT LIST': [{ 'ACCOUNT ID': '2', 'ACCOUNT NAME': 'deploy' }] }
      return Response.json({ operation: { result: { status: 'Success' }, Details: data } })
    }
    if (provider === 'devolutions') {
      if (p.endsWith('/login')) {
        assert.equal(options.method, 'POST')
        assert.equal(JSON.parse(options.body).appSecret, 'fixture-token')
        return Response.json({ tokenId: 'devo-session' })
      }
      assert.equal(options.headers.tokenId, 'devo-session')
      if (p.endsWith('/logout')) {
        assert.equal(options.method, 'POST')
        return Response.json({ ok: true })
      }
      if (p.endsWith('/entry'))
        return Response.json({ data: [{ id: ENTRY, name: 'Production', password: 'do-not-expose-in-list' }] })
      if (p.endsWith('/entry/' + ENTRY))
        return Response.json({ id: ENTRY, host: 'server.test', username: 'deploy', password })
    }
    throw Error('unexpected fixture route ' + p)
  }
  const run = async (file: string, args: string[], env: NodeJS.ProcessEnv) => {
    calls.push({ file, args, env })
    assert(!args.includes('fixture-token'))
    assert(!args.includes(password))
    if (provider === 'keeper') {
      assert(args.includes('--no-cache'))
      assert(args.includes('--profile-name'))
      assert(!env.KSM_TOKEN)
      if (args.includes('list')) return JSON.stringify([{ uid: itemId, title: 'Production' }])
      assert(args.includes('--force-array'))
      assert.equal(args[args.indexOf('--uid') + 1], itemId)
      return JSON.stringify([
        {
          uid: itemId,
          fields: [
            { type: 'host', value: [{ hostName: 'server.test', port: '2222' }] },
            { type: 'login', value: ['deploy'] },
            { type: 'password', value: [password] },
          ],
        },
      ])
    }
    assert.equal(provider, 'rdm')
    assert(args.includes('-NonInteractive'))
    assert(args.includes('-File'))
    assert(!args.includes('-Command'))
    const data = JSON.parse(env.CYBERDOG_RDM_REQUEST ?? '{}')
    assert.equal(data.dataSourceId, GUID)
    if (data.operation === 'list') return JSON.stringify([{ id: ENTRY, name: 'Production' }])
    return JSON.stringify({ id: ENTRY, host: 'server.test', user: 'deploy', password })
  }
  const store = createVaults({
    directory,
    safeStorage,
    fetch,
    authorize: async () => {
      if (!paid) throw Error('access_denied')
    },
    run,
    platform: provider === 'rdm' ? 'win32' : process.platform,
  })
  return {
    store,
    config,
    itemId,
    directory,
    calls,
    setPassword: (value: string) => (password = value),
    revoke: () => (paid = false),
    cleanup: () => fs.rmSync(directory, { recursive: true, force: true }),
  }
}
describe.each(['teampass', 'keeper', 'manageengine', 'devolutions', 'rdm'])('%s vault', provider => {
  const f = fixture(provider)
  let connectorId = ''
  let pinId = ''
  afterAll(() => f.cleanup())
  beforeAll(async () => {
    connectorId = (await f.store.saveConnector(f.config)).id
  })

  it('lists the entry without any secret', async () => {
    const items = await f.store.browse(connectorId)
    assert.equal(items.length, 1)
    assert.equal(items[0]?.id, f.itemId)
    assert(!JSON.stringify(items).includes('secret'))
    assert(!JSON.stringify(items).includes('do-not-expose'))
  })

  it('previews the host and the user without the password', async () => {
    const preview = await f.store.preview(connectorId, f.itemId)
    assert.equal(preview.host, 'server.test')
    assert.equal(preview.user, 'deploy')
    assert(!JSON.stringify(preview).includes('fixture-secret'))
    pinId = await f.store.pin({
      vaultId: connectorId,
      itemId: f.itemId,
      name: 'Production',
      host: preview.host,
      user: preview.user,
      port: preview.port,
    })
  })

  it('resolves the current password, read again after a rotation', async () => {
    assert.equal((await f.store.resolve(pinId)).vaultPassword, 'fixture-secret')
    f.setPassword('rotated-secret')
    assert.equal((await f.store.resolve(pinId)).vaultPassword, 'rotated-secret')
  })

  it('never saves the token, a password or a session', () => {
    const persisted = safeStorage.decryptString(fs.readFileSync(path.join(f.directory, 'secret-vaults.bin')))
    for (const secret of ['fixture-token', 'fixture-secret', 'rotated-secret', 'devo-session'])
      assert(!persisted.includes(secret), secret)
    assert(!JSON.stringify(f.store.list()).includes('fixture-token'))
  })

  it('refuses to resolve once locked, and again after unlocking', async () => {
    f.store.lock(connectorId)
    await assert.rejects(() => f.store.resolve(pinId), /vault.locked/)
    await f.store.unlock(connectorId, ['keeper', 'rdm'].includes(provider) ? '' : 'fixture-token')
    assert((await f.store.resolve(pinId)).vaultPassword)
  })

  it('stops resolving once the access is revoked', async () => {
    f.revoke()
    await assert.rejects(() => f.store.resolve(pinId), /access_denied/)
  })

  it.runIf(provider === 'devolutions')('logs out every temporary API session', () => {
    const count = (end: string) => f.calls.filter(c => c.url?.endsWith(end)).length
    assert.equal(count('/login'), count('/logout'))
  })
})

test('refuses a vault address over plain http, with a login or with a query', () => {
  for (const url of ['http://fixture.test', 'https://user:secret@fixture.test', 'https://fixture.test?token=secret'])
    assert.throws(() => baseURL(url), /vault.url_error/)
})

describe('refusals', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-vault-denials-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('TeamPass: a malformed list, an entry out of the folders and a path in an id', async () => {
    const store = createVaults({
      directory: dir,
      safeStorage,
      authorize: async () => {},
      fetch: async () => Response.json([{ id: 1, id_tree: 3, label: 'Outside', pwd: 'sensitive' }]),
    })
    const connector = await store.saveConnector({
      provider: 'teampass',
      name: 'TeamPass',
      url: 'https://fixture.test',
      folderIds: '1',
      token: 'token',
    })
    await assert.rejects(() => store.browse(connector.id), { message: 'vault.response' })
    await assert.rejects(() => store.preview(connector.id, '1'), { message: 'vault.denied' })
    await assert.rejects(() => store.preview(connector.id, '../1'), { message: 'vault.invalid' })
  })

  it('ManageEngine: an approval still required is a denial', async () => {
    const pmp = createVaults({
      directory: path.join(dir, 'pmp'),
      safeStorage,
      authorize: async () => {},
      fetch: async () =>
        Response.json({ operation: { result: { status: 'Failed', message: 'PASSWORD SECRET approval required' } } }),
    })
    const p = await pmp.saveConnector({
      provider: 'manageengine',
      name: 'PMP',
      url: 'https://fixture.test',
      token: 'token',
    })
    await assert.rejects(() => pmp.browse(p.id), { message: 'vault.denied' })
  })

  it('Remote Desktop Manager only on Windows', async () => {
    const unsupported = createVaults({
      directory: path.join(dir, 'rdm'),
      safeStorage,
      authorize: async () => {},
      fetch: async () => {
        throw new Error('no request expected')
      },
      platform: 'darwin',
    })
    await assert.rejects(
      () => unsupported.saveConnector({ provider: 'rdm', name: 'RDM', dataSourceId: GUID, remoteVaultId: GUID }),
      { message: 'vault.windows_only' },
    )
  })
})

test('reads a Keeper key pair as the private key', () => {
  assert.equal(
    keeperFields({ fields: [{ type: 'keyPair', value: [{ privateKey: 'private-key' }] }] }).private_key,
    'private-key',
  )
})

test('Devolutions logout on access failure and no response-body leakage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-devo-fail-'))
  let logout = false
  try {
    const store = createVaults({
      directory: dir,
      safeStorage,
      authorize: async () => {},
      fetch: async (url: string) => {
        if (url.endsWith('/login')) return Response.json({ tokenId: 'temporary' })
        if (url.endsWith('/logout')) {
          logout = true
          return Response.json({})
        }
        return new Response('sensitive backend detail', { status: 403 })
      },
    })
    const connector = await store.saveConnector({
      provider: 'devolutions',
      name: 'Devo',
      url: 'https://fixture.test/dvls',
      applicationKey: GUID,
      remoteVaultId: GUID,
      token: 'secret',
    })
    await assert.rejects(() => store.browse(connector.id), { message: 'vault.denied' })
    assert(logout)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('changing the destination never reuses a remembered or runtime API secret', async () => {
  const f = fixture('manageengine')
  try {
    const c = await f.store.saveConnector({ ...f.config, rememberToken: true })
    assert.equal(c.hasSavedToken, true)
    const moved = await f.store.saveConnector({ ...c, url: 'https://another.test/pmp', rememberToken: true })
    assert.equal(moved.hasSavedToken, false)
    assert.equal(moved.locked, true)
    await assert.rejects(() => f.store.browse(c.id), { message: 'vault.locked' })
  } finally {
    f.cleanup()
  }
})

// Secret vaults: address and path checks, HashiCorp Vault over a fake API, Bitwarden and 1Password through fake
// command-line tools, AWS Secrets Manager and Azure Key Vault, and the failures (denied, malformed, too large,
// locked while reading, no keychain). Secrets never reach the lists, the previews or the saved file.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  cliExecutable,
  createVaults,
  endpoint,
  fieldsOf,
  normalize,
  segments,
} from '../../../src/main/features/workspace/vaults/secret-vaults'
import type { SecretStorage } from '../../../src/main/features/workspace/sealed-file'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-vault-test-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const safeStorage: SecretStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from(Buffer.from(s).map(n => n ^ 93)),
  decryptString: b => Buffer.from(b.map(n => n ^ 93)).toString(),
}
let allowed = true
const authorize = async () => {
  if (!allowed) throw Error('access_denied')
}
const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } })
const executable = (name: string) => path.join(root, name + (process.platform === 'win32' ? '.exe' : ''))
/** what a store saved, decrypted */
const savedIn = (directory: string) =>
  safeStorage.decryptString(fs.readFileSync(path.join(directory, 'secret-vaults.bin')))
const noRequest = async (): Promise<Response> => {
  throw new Error('no request expected')
}

describe('address and path checks', () => {
  it('accepts only a bare https vault address', () => {
    for (const url of [
      'http://vault.test',
      'https://name:token@vault.test',
      'https://vault.test/path',
      'https://vault.test?token=x',
      'file:///tmp',
    ])
      expect(() => endpoint(url), url).toThrow(/vault.url_error/)
  })

  it('refuses a secret path that climbs, doubles a slash, looks like an option or spans lines', () => {
    for (const p of ['../password', 'foo/../bar', 'foo//bar', '-option', 'a\nsecret'])
      expect(() => segments(p), p).toThrow(/vault.invalid/)
    expect(segments('production/space name')).toBe('production/space%20name')
  })

  it('runs only the expected command-line tool', () => {
    expect(() => cliExecutable('onepassword', '/tmp/bash')).toThrow(/vault.cli/)
    expect(() => cliExecutable('bitwarden', '/tmp/bw.cmd')).toThrow(/vault.cli/)
  })

  it('reads the usual field names, a custom mapping and a Bitwarden URI', () => {
    expect(normalize({ host: 'host', username: 'root', pass: 'pw', private_key: 'key' })).toEqual({
      host: 'host',
      user: 'root',
      port: '22',
      password: 'pw',
      privateKey: 'key',
      passphrase: '',
    })
    expect(normalize({ custom: 'value' }, { password: 'custom' }).password).toBe('value')
    const bitwarden = { sshKey: { privateKey: 'KEY' }, login: { uris: [{ uri: 'sftp://alice@host:2222' }] } }
    expect(fieldsOf(bitwarden, 'bitwarden').host).toBe('host')
  })
})

describe('HashiCorp Vault', () => {
  const directory = path.join(root, 'hashicorp')
  let password = 'initial-password'
  const fetch = async (url: string, opts: Record<string, any>) => {
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.headers['X-Vault-Token'], 'vault-token')
    if (url.includes('/metadata/'))
      return json({ data: { keys: url.includes('production/db') ? ['database'] : ['app', 'db/'] } })
    const secret = {
      host: 'server.example.test',
      username: 'deploy',
      password,
      private_key: 'PRIVATE-KEY-SECRET',
      passphrase: 'PASSPHRASE-SECRET',
      port: '2222',
      extra: 'ignored',
    }
    return json({ data: { data: secret } })
  }
  const open = () => createVaults({ directory, safeStorage, fetch, authorize })
  const vaults = open()
  const config = {
    provider: 'hashicorp',
    name: 'Production',
    url: 'https://vault.example.test',
    mount: 'secret',
    prefix: 'production',
    token: 'vault-token',
  }
  let connector: Awaited<ReturnType<typeof vaults.saveConnector>>
  let pin = ''
  const server = { vaultId: '', itemId: 'production/app', host: 'server.example.test', user: 'deploy', port: '2222' }

  beforeAll(async () => {
    connector = await vaults.saveConnector(config)
    server.vaultId = connector.id
  })
  afterAll(() => {
    allowed = true
  })

  it('never returns the token', () => {
    expect(JSON.stringify(connector)).not.toContain('vault-token')
    expect(JSON.stringify(vaults.list())).not.toContain('vault-token')
  })

  it('lists the secrets under its prefix, folders included', async () => {
    const inventory = await vaults.browse(connector.id)
    expect(inventory).toHaveLength(2)
    expect(inventory.some(i => i.id === 'production/db/database')).toBe(true)
  })

  it('previews an entry of its prefix only, without its secrets', async () => {
    await expect(vaults.preview(connector.id, 'other/secret')).rejects.toThrow(/vault.invalid/)
    const preview = await vaults.preview(connector.id, 'production/app')
    expect(preview.host).toBe('server.example.test')
    expect(JSON.stringify(preview)).not.toContain('PRIVATE-KEY-SECRET')
    expect(JSON.stringify(preview)).not.toContain(password)
  })

  it('reads the password again on each connection', async () => {
    pin = await vaults.pin({ ...server, name: 'VM' })
    expect(JSON.stringify(vaults.pins())).not.toContain(password)
    expect((await vaults.resolve(pin)).vaultPassword).toBe('initial-password')
    password = 'rotated-password'
    expect((await vaults.resolve(pin)).vaultPassword).toBe('rotated-password')
  })

  it('saves neither the token nor a secret of an entry', () => {
    const stored = savedIn(directory)
    for (const secret of [
      'initial-password',
      'rotated-password',
      'PRIVATE-KEY-SECRET',
      'PASSPHRASE-SECRET',
      'vault-token',
    ])
      expect(stored).not.toContain(secret)
  })

  it('keeps the trusted host fingerprint when renamed, and forgets it when the host changes', async () => {
    vaults.fingerprint(pin, 'trusted-fingerprint')
    expect(vaults.pins()[0]?.fp).toBe('trusted-fingerprint')
    await vaults.pin({ ...server, id: pin, name: 'Renamed' })
    expect(vaults.pins()[0]?.fp).toBe('trusted-fingerprint')
    await vaults.pin({ ...server, id: pin, name: 'Moved', host: 'other-host' })
    expect(vaults.pins()[0]?.fp).toBeUndefined()
  })

  it('locks, and unlocks with the token', async () => {
    vaults.lock(connector.id)
    await expect(vaults.resolve(pin)).rejects.toThrow(/vault.locked/)
    await vaults.unlock(connector.id, 'vault-token')
    expect((await vaults.resolve(pin)).vaultPassword).toBeTruthy()
  })

  it('stops reading once the access is revoked', async () => {
    allowed = false
    await expect(vaults.resolve(pin)).rejects.toThrow(/access_denied/)
    await expect(vaults.browse(connector.id)).rejects.toThrow(/access_denied/)
    allowed = true
  })

  it('starts locked after a restart, unless the token is remembered', async () => {
    const fresh = open()
    expect(fresh.list()[0]?.locked).toBe(true)
    await expect(fresh.resolve(pin)).rejects.toThrow(/vault.locked/)
    await vaults.saveConnector({ ...connector, token: 'vault-token', rememberToken: true })
    const remembered = open()
    expect(remembered.list()[0]?.hasSavedToken).toBe(true)
    expect((await remembered.resolve(pin)).vaultPassword).toBe('rotated-password')
    remembered.lock(connector.id)
    await expect(remembered.resolve(pin)).rejects.toThrow(/vault.locked/)
    await remembered.unlock(connector.id, '')
    expect((await remembered.resolve(pin)).vaultPassword).toBeTruthy()
  })

  it('removes the servers pinned from a removed vault', async () => {
    await vaults.remove(connector.id)
    expect(vaults.pins().some(p => p.vaultId === connector.id)).toBe(false)
  })
})

describe('command-line vaults', () => {
  const directory = path.join(root, 'cli')
  const itemId = '12345678-1234-1234-1234-123456789abc'
  const opId = 'abcdefghijklmnopqrstuvwxyz'
  const calls: Array<{ file: string; args: string[]; env: NodeJS.ProcessEnv }> = []
  const bitwarden = (args: string[], env: NodeJS.ProcessEnv) => {
    assert.equal(env.BW_SESSION, 'bw-secret-session')
    assert(args.includes('--nointeraction'))
    if (args[0] === 'list') return [{ id: itemId, name: 'Production', login: { password: 'SHOULD-NOT-LEAK' } }]
    const login = {
      username: 'root',
      password: 'BW-PASSWORD',
      uris: [{ uri: 'ssh://root@bitwarden.example.test:2200' }],
    }
    return { id: itemId, name: 'Production', login }
  }
  const onePassword = (args: string[]) => {
    if (args[1] === 'list') return [{ id: opId, title: 'SSH', fields: [{ id: 'password', value: 'SHOULD-NOT-LEAK' }] }]
    const fields = [
      { id: 'private_key', value: 'INTERNAL-KEY-FORMAT' },
      { id: 'host', value: 'op.example.test' },
      { id: 'username', value: 'root' },
    ]
    return { id: opId, category: 'SSH_KEY', vault: { id: opId }, fields }
  }
  const run = async (file: string, args: string[], env: NodeJS.ProcessEnv) => {
    calls.push({ file, args, env })
    assert(!args.some(a => a.includes('bw-secret-session')))
    if (/bw(?:\.exe)?$/.test(file)) return JSON.stringify(bitwarden(args, env))
    assert(!env.BW_SESSION)
    assert(!env.OP_SERVICE_ACCOUNT_TOKEN)
    if (args[0] === 'read') return 'OPENSSH-PRIVATE-KEY'
    return JSON.stringify(onePassword(args))
  }
  const vaults = createVaults({ directory, safeStorage, fetch: noRequest, authorize, run })
  const tool = (name: string) => calls.filter(c => new RegExp(`${name}(?:\\.exe)?$`).test(c.file))

  it('Bitwarden: lists without passwords, previews the address of its URI and resolves the password', async () => {
    const bw = await vaults.saveConnector({
      provider: 'bitwarden',
      name: 'Bitwarden',
      cliPath: executable('bw'),
      token: 'bw-secret-session',
    })
    expect(JSON.stringify(await vaults.browse(bw.id))).not.toContain('SHOULD-NOT-LEAK')
    const preview = await vaults.preview(bw.id, itemId)
    expect(preview).toMatchObject({ host: 'bitwarden.example.test', port: '2200' })
    expect(JSON.stringify(preview)).not.toContain('BW-PASSWORD')
    const pin = await vaults.pin({ vaultId: bw.id, itemId, name: 'BW server', ...preview })
    expect((await vaults.resolve(pin)).vaultPassword).toBe('BW-PASSWORD')
  })

  it('Bitwarden: syncs before reading, and never saves the session', () => {
    expect(tool('bw').some(c => c.args[0] === 'sync')).toBe(true)
    expect(savedIn(directory)).not.toContain('bw-secret-session')
  })

  it('1Password: reads the key in the OpenSSH format, with the cache off', async () => {
    const op = await vaults.saveConnector({ provider: 'onepassword', name: '1Password', cliPath: executable('op') })
    expect(JSON.stringify(await vaults.browse(op.id))).not.toContain('SHOULD-NOT-LEAK')
    const server = { vaultId: op.id, itemId: opId, name: 'OP server', host: 'op.example.test', user: 'root', port: 22 }
    const pin = await vaults.pin(server)
    expect((await vaults.resolve(pin)).vaultPrivateKey).toBe('OPENSSH-PRIVATE-KEY')
    expect(tool('op').some(c => c.args[0] === 'read' && c.args[1]?.endsWith('?ssh-format=openssh'))).toBe(true)
    expect(tool('op').every(c => c.env.OP_CACHE === 'false')).toBe(true)
    vaults.lockAll()
    await expect(vaults.resolve(pin)).rejects.toThrow(/vault.locked/)
  })
})

describe('cloud vaults', () => {
  const directory = path.join(root, 'cloud-providers')
  const run = async (file: string, args: string[]) => {
    assert(/aws(?:\.exe)?$/.test(file))
    assert(args.includes('--region') && args.includes('eu-west-1'))
    assert(!args.includes('--no-verify-ssl'))
    if (args[1] === 'list-secrets') return JSON.stringify({ SecretList: [{ Name: 'prod/app' }, { Name: 'outside' }] })
    assert(args.includes('AWSCURRENT'))
    return JSON.stringify({
      SecretString: JSON.stringify({ host: 'aws-host', user: 'deploy', password: 'aws-secret' }),
    })
  }
  const fetch = async (url: string, options: Record<string, any>) => {
    assert(url.startsWith('https://company.vault.azure.net/'))
    assert.equal(options.headers.Authorization, 'Bearer azure-session')
    assert.equal(options.redirect, 'error')
    if (url.includes('maxresults'))
      return json({ value: [{ id: 'https://company.vault.azure.net/secrets/server', attributes: { enabled: true } }] })
    return json({ value: JSON.stringify({ host: 'azure-host', user: 'deploy', password: 'azure-secret' }) })
  }
  const vaults = createVaults({ directory, safeStorage, authorize, run, fetch })
  const server = { user: 'deploy', port: 22 }

  it('AWS Secrets Manager: lists its prefix only, and resolves the current version', async () => {
    const aws = await vaults.saveConnector({
      provider: 'aws',
      name: 'AWS',
      cliPath: executable('aws'),
      awsProfile: 'company',
      region: 'eu-west-1',
      prefix: 'prod/',
    })
    expect(await vaults.browse(aws.id)).toHaveLength(1)
    const preview = await vaults.preview(aws.id, 'prod/app')
    expect(preview.host).toBe('aws-host')
    expect(JSON.stringify(preview)).not.toContain('aws-secret')
    const pin = await vaults.pin({
      ...server,
      vaultId: aws.id,
      itemId: 'prod/app',
      name: 'AWS server',
      host: 'aws-host',
    })
    expect((await vaults.resolve(pin)).vaultPassword).toBe('aws-secret')
    await expect(vaults.preview(aws.id, 'outside')).rejects.toThrow(/vault.invalid/)
    vaults.lock(aws.id)
    await expect(vaults.resolve(pin)).rejects.toThrow(/vault.locked/)
  })

  it('Azure Key Vault: lists, previews and resolves, without saving the session', async () => {
    const azure = await vaults.saveConnector({
      provider: 'azure',
      name: 'Azure',
      azureVault: 'company',
      token: 'azure-session',
    })
    expect((await vaults.browse(azure.id))[0]?.id).toBe('server')
    expect((await vaults.preview(azure.id, 'server')).host).toBe('azure-host')
    const pin = await vaults.pin({ ...server, vaultId: azure.id, itemId: 'server', name: 'Azure', host: 'azure-host' })
    expect((await vaults.resolve(pin)).vaultPassword).toBe('azure-secret')
    expect(savedIn(directory)).not.toContain('azure-session')
  })

  it('Azure Key Vault: never follows a next page on another origin with the bearer token', async () => {
    const redirect = createVaults({
      directory: path.join(root, 'azure-redirect'),
      safeStorage,
      authorize,
      fetch: async () => json({ value: [], nextLink: 'https://attacker.example/secrets?token=bad' }),
    })
    const blocked = await redirect.saveConnector({
      provider: 'azure',
      name: 'Blocked',
      azureVault: 'company',
      token: 'azure-session',
    })
    await expect(redirect.browse(blocked.id)).rejects.toThrow(/vault.invalid/)
  })
})

describe('failures', () => {
  const hashicorp = async (name: string, fetch: () => Promise<Response>) => {
    const vaults = createVaults({ directory: path.join(root, name), safeStorage, authorize, fetch })
    const connector = await vaults.saveConnector({
      provider: 'hashicorp',
      name,
      url: 'https://vault.example.test',
      token: 'vault-token',
    })
    return { vaults, id: connector.id }
  }

  it('a refusal says denied, without the body of the answer', async () => {
    const { vaults, id } = await hashicorp('denied', async () => new Response('TOKEN-SECRET', { status: 403 }))
    await expect(vaults.browse(id)).rejects.toThrow(/^vault.denied$/)
  })

  it('an answer that is not JSON is malformed, without its text', async () => {
    const { vaults, id } = await hashicorp('bad', async () => new Response('password: SECRET'))
    await expect(vaults.browse(id)).rejects.toThrow(/^vault.response$/)
  })

  it('an answer too large is refused', async () => {
    const size = String(3 * 1024 * 1024)
    const { vaults, id } = await hashicorp(
      'limit',
      async () => new Response('{}', { headers: { 'content-length': size } }),
    )
    await expect(vaults.browse(id)).rejects.toThrow(/vault.limit/)
  })

  it('locking discards a secret already being read', async () => {
    let started = () => {}
    let release = () => {}
    const reading = new Promise<void>(resolve => (started = resolve))
    const gate = new Promise<void>(resolve => (release = resolve))
    const { vaults, id } = await hashicorp('race', async () => {
      started()
      await gate
      return json({ data: { data: { password: 'must-not-be-used' } } })
    })
    const preview = vaults.preview(id, 'entry')
    await reading
    vaults.lock(id)
    release()
    await expect(preview).rejects.toThrow(/vault.locked/)
  })

  it('without a keychain: works with no vault, and refuses to remember a token', async () => {
    const unsafe = createVaults({
      directory: path.join(root, 'unsafe'),
      safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' },
      fetch: noRequest,
      authorize,
    })
    expect(unsafe.pins()).toEqual([])
    const remember = {
      provider: 'hashicorp',
      name: 'Unsafe',
      url: 'https://vault.test',
      token: 'x',
      rememberToken: true,
    }
    await expect(unsafe.saveConnector(remember)).rejects.toThrow(/vault.storage/)
  })
})

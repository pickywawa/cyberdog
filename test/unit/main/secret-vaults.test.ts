// @ts-nocheck -- ported JavaScript scenario: its fake vault servers are loosely typed
import { it } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  createVaults,
  normalize,
  fieldsOf,
  endpoint,
  segments,
  cliExecutable,
} from '../../../src/main/features/workspace/vaults/secret-vaults'

it('Secret vaults', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-vault-test-'))
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: s => Buffer.from(s).map(n => n ^ 93),
    decryptString: b =>
      Buffer.from(b)
        .map(n => n ^ 93)
        .toString(),
  }
  let allowed = true,
    requests = [],
    password = 'initial-password',
    cliCalls = []
  const executable = name => path.join(directory, name + (process.platform === 'win32' ? '.exe' : ''))
  const itemId = '12345678-1234-1234-1234-123456789abc'
  const authorize = async () => {
    if (!allowed) throw Error('access_denied')
  }
  const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } })
  const fetch = async (url, opts) => {
    requests.push({ url, opts })
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.headers['X-Vault-Token'], 'vault-token')
    if (url.includes('/metadata/'))
      return json({ data: { keys: url.includes('production/db') ? ['database'] : ['app', 'db/'] } })
    return json({
      data: {
        data: {
          host: 'server.example.test',
          username: 'deploy',
          password,
          private_key: 'PRIVATE-KEY-SECRET',
          passphrase: 'PASSPHRASE-SECRET',
          port: '2222',
          extra: 'ignored',
        },
      },
    })
  }
  const run = async (file, args, env) => {
    cliCalls.push({ file, args, env })
    assert(!args.some(a => a.includes('bw-secret-session')))
    if (/bw(?:\.exe)?$/.test(file)) {
      assert.equal(env.BW_SESSION, 'bw-secret-session')
      assert(args.includes('--nointeraction'))
      return JSON.stringify(
        args[0] === 'list'
          ? [{ id: itemId, name: 'Production', login: { password: 'SHOULD-NOT-LEAK' } }]
          : {
              id: itemId,
              name: 'Production',
              login: {
                username: 'root',
                password: 'BW-PASSWORD',
                uris: [{ uri: 'ssh://root@bitwarden.example.test:2200' }],
              },
            },
      )
    }
    assert(!env.BW_SESSION)
    assert(!env.OP_SERVICE_ACCOUNT_TOKEN)
    if (args[0] === 'read') return 'OPENSSH-PRIVATE-KEY'
    return JSON.stringify(
      args[1] === 'list'
        ? [{ id: 'abcdefghijklmnopqrstuvwxyz', title: 'SSH', fields: [{ id: 'password', value: 'SHOULD-NOT-LEAK' }] }]
        : {
            id: 'abcdefghijklmnopqrstuvwxyz',
            category: 'SSH_KEY',
            vault: { id: 'abcdefghijklmnopqrstuvwxyz' },
            fields: [
              { id: 'private_key', value: 'INTERNAL-KEY-FORMAT' },
              { id: 'host', value: 'op.example.test' },
              { id: 'username', value: 'root' },
            ],
          },
    )
  }
  await (async () => {
    try {
      assert.throws(() => endpoint('http://vault.test'), /vault.url_error/)
      for (const u of [
        'https://name:token@vault.test',
        'https://vault.test/path',
        'https://vault.test?token=x',
        'file:///tmp',
      ])
        assert.throws(() => endpoint(u), /vault.url_error/)
      for (const p of ['../password', 'foo/../bar', 'foo//bar', '-option', 'a\nsecret'])
        assert.throws(() => segments(p), /vault.invalid/)
      assert.equal(segments('production/space name'), 'production/space%20name')
      assert.throws(() => cliExecutable('onepassword', '/tmp/bash'), /vault.cli/)
      assert.throws(() => cliExecutable('bitwarden', '/tmp/bw.cmd'), /vault.cli/)
      assert.deepEqual(normalize({ host: 'host', username: 'root', pass: 'pw', private_key: 'key' }), {
        host: 'host',
        user: 'root',
        port: '22',
        password: 'pw',
        privateKey: 'key',
        passphrase: '',
      })
      assert.equal(normalize({ custom: 'value' }, { password: 'custom' }).password, 'value')
      assert.equal(
        fieldsOf({ sshKey: { privateKey: 'KEY' }, login: { uris: [{ uri: 'sftp://alice@host:2222' }] } }, 'bitwarden')
          .host,
        'host',
      )
      const vaults = createVaults({ directory, safeStorage, fetch, authorize, run })
      const c = await vaults.saveConnector({
        provider: 'hashicorp',
        name: 'Production',
        url: 'https://vault.example.test',
        mount: 'secret',
        prefix: 'production',
        token: 'vault-token',
      })
      assert(!JSON.stringify(c).includes('vault-token'))
      const inventory = await vaults.browse(c.id)
      assert.equal(inventory.length, 2)
      assert(inventory.some(i => i.id === 'production/db/database'))
      await assert.rejects(() => vaults.preview(c.id, 'other/secret'), /vault.invalid/)
      const preview = await vaults.preview(c.id, 'production/app')
      assert.equal(preview.host, 'server.example.test')
      assert(!JSON.stringify(preview).includes('PRIVATE-KEY-SECRET'))
      assert(!JSON.stringify(preview).includes(password))
      const pin = await vaults.pin({
        vaultId: c.id,
        itemId: 'production/app',
        name: 'VM',
        host: preview.host,
        user: preview.user,
        port: preview.port,
      })
      assert(!JSON.stringify(vaults.pins()).includes(password))
      assert(!JSON.stringify(vaults.list()).includes('vault-token'))
      assert.equal((await vaults.resolve(pin)).vaultPassword, password)
      password = 'rotated-password'
      assert.equal(
        (await vaults.resolve(pin)).vaultPassword,
        'rotated-password',
        'read latest credentials on each connection',
      )
      const stored = safeStorage.decryptString(fs.readFileSync(path.join(directory, 'secret-vaults.bin')))
      for (const secret of [
        'initial-password',
        'rotated-password',
        'PRIVATE-KEY-SECRET',
        'PASSPHRASE-SECRET',
        'vault-token',
      ])
        assert(!stored.includes(secret), 'no runtime token or entry secret in storage')
      vaults.fingerprint(pin, 'trusted-fingerprint')
      assert.equal(vaults.pins()[0].fp, 'trusted-fingerprint')
      await vaults.pin({
        id: pin,
        vaultId: c.id,
        itemId: 'production/app',
        name: 'Renamed',
        host: preview.host,
        user: preview.user,
        port: preview.port,
      })
      assert.equal(vaults.pins()[0].fp, 'trusted-fingerprint')
      await vaults.pin({
        id: pin,
        vaultId: c.id,
        itemId: 'production/app',
        name: 'Moved',
        host: 'other-host',
        user: preview.user,
        port: preview.port,
      })
      assert.equal(vaults.pins()[0].fp, undefined)
      vaults.lock(c.id)
      await assert.rejects(() => vaults.resolve(pin), /vault.locked/)
      await vaults.unlock(c.id, 'vault-token')
      assert((await vaults.resolve(pin)).vaultPassword)
      allowed = false
      await assert.rejects(() => vaults.resolve(pin), /access_denied/)
      await assert.rejects(() => vaults.browse(c.id), /access_denied/)
      allowed = true
      const fresh = createVaults({ directory, safeStorage, fetch, authorize, run })
      assert.equal(fresh.list()[0].locked, true)
      await assert.rejects(() => fresh.resolve(pin), /vault.locked/)
      await vaults.saveConnector({ ...c, token: 'vault-token', rememberToken: true })
      const remembered = createVaults({ directory, safeStorage, fetch, authorize, run })
      assert.equal(remembered.list()[0].hasSavedToken, true)
      assert.equal((await remembered.resolve(pin)).vaultPassword, 'rotated-password')
      remembered.lock(c.id)
      await assert.rejects(() => remembered.resolve(pin), /vault.locked/)
      await remembered.unlock(c.id, '')
      assert((await remembered.resolve(pin)).vaultPassword)
      const bw = await vaults.saveConnector({
        provider: 'bitwarden',
        name: 'Bitwarden',
        cliPath: executable('bw'),
        token: 'bw-secret-session',
      })
      const bwItems = await vaults.browse(bw.id)
      assert(!JSON.stringify(bwItems).includes('SHOULD-NOT-LEAK'))
      const bwPreview = await vaults.preview(bw.id, itemId)
      assert.equal(bwPreview.host, 'bitwarden.example.test')
      assert.equal(bwPreview.port, '2200')
      assert(!JSON.stringify(bwPreview).includes('BW-PASSWORD'))
      const bwPin = await vaults.pin({
        vaultId: bw.id,
        itemId,
        name: 'BW server',
        host: bwPreview.host,
        user: bwPreview.user,
        port: bwPreview.port,
      })
      assert.equal((await vaults.resolve(bwPin)).vaultPassword, 'BW-PASSWORD')
      assert(
        !safeStorage
          .decryptString(fs.readFileSync(path.join(directory, 'secret-vaults.bin')))
          .includes('bw-secret-session'),
      )
      const op = await vaults.saveConnector({ provider: 'onepassword', name: '1Password', cliPath: executable('op') })
      assert(!JSON.stringify(await vaults.browse(op.id)).includes('SHOULD-NOT-LEAK'))
      const opPin = await vaults.pin({
        vaultId: op.id,
        itemId: 'abcdefghijklmnopqrstuvwxyz',
        name: 'OP server',
        host: 'op.example.test',
        user: 'root',
        port: 22,
      })
      assert.equal((await vaults.resolve(opPin)).vaultPrivateKey, 'OPENSSH-PRIVATE-KEY')
      assert(cliCalls.some(c => c.args[0] === 'read' && c.args[1].endsWith('?ssh-format=openssh')))
      vaults.lockAll()
      await assert.rejects(() => vaults.resolve(opPin), /vault.locked/)
      await vaults.remove(c.id)
      assert(!vaults.pins().some(p => p.vaultId === c.id))
      const refused = createVaults({
        directory: path.join(directory, 'denied'),
        safeStorage,
        authorize,
        fetch: async () => new Response('TOKEN-SECRET', { status: 403 }),
      })
      const rc = await refused.saveConnector({
        provider: 'hashicorp',
        name: 'Denied',
        url: 'https://vault.example.test',
        token: 'vault-token',
      })
      await assert.rejects(() => refused.browse(rc.id), { message: 'vault.denied' })
      const malformed = createVaults({
        directory: path.join(directory, 'bad'),
        safeStorage,
        authorize,
        fetch: async () => new Response('password: SECRET'),
      })
      const mc = await malformed.saveConnector({
        provider: 'hashicorp',
        name: 'Malformed',
        url: 'https://vault.example.test',
        token: 'vault-token',
      })
      await assert.rejects(() => malformed.browse(mc.id), { message: 'vault.response' })
      const cloudVaults = createVaults({
        directory: path.join(directory, 'cloud-providers'),
        safeStorage,
        authorize,
        run: async (file, args) => {
          assert(/aws(?:\.exe)?$/.test(file))
          assert(args.includes('--region'))
          assert(args.includes('eu-west-1'))
          assert(!args.includes('--no-verify-ssl'))
          if (args[1] === 'list-secrets')
            return JSON.stringify({ SecretList: [{ Name: 'prod/app' }, { Name: 'outside' }] })
          assert(args.includes('AWSCURRENT'))
          return JSON.stringify({
            SecretString: JSON.stringify({ host: 'aws-host', user: 'deploy', password: 'aws-secret' }),
          })
        },
        fetch: async (url, options) => {
          assert(url.startsWith('https://company.vault.azure.net/'))
          assert.equal(options.headers.Authorization, 'Bearer azure-session')
          assert.equal(options.redirect, 'error')
          if (url.includes('maxresults'))
            return json({
              value: [{ id: 'https://company.vault.azure.net/secrets/server', attributes: { enabled: true } }],
            })
          return json({ value: JSON.stringify({ host: 'azure-host', user: 'deploy', password: 'azure-secret' }) })
        },
      })
      const aws = await cloudVaults.saveConnector({
        provider: 'aws',
        name: 'AWS',
        cliPath: executable('aws'),
        awsProfile: 'company',
        region: 'eu-west-1',
        prefix: 'prod/',
      })
      assert.equal((await cloudVaults.browse(aws.id)).length, 1)
      const awsPreview = await cloudVaults.preview(aws.id, 'prod/app')
      assert.equal(awsPreview.host, 'aws-host')
      assert(!JSON.stringify(awsPreview).includes('aws-secret'))
      const awsPin = await cloudVaults.pin({
        vaultId: aws.id,
        itemId: 'prod/app',
        name: 'AWS server',
        host: 'aws-host',
        user: 'deploy',
        port: 22,
      })
      assert.equal((await cloudVaults.resolve(awsPin)).vaultPassword, 'aws-secret')
      await assert.rejects(() => cloudVaults.preview(aws.id, 'outside'), /vault.invalid/)
      const azure = await cloudVaults.saveConnector({
        provider: 'azure',
        name: 'Azure',
        azureVault: 'company',
        token: 'azure-session',
      })
      assert.equal((await cloudVaults.browse(azure.id))[0].id, 'server')
      assert.equal((await cloudVaults.preview(azure.id, 'server')).host, 'azure-host')
      const azurePin = await cloudVaults.pin({
        vaultId: azure.id,
        itemId: 'server',
        name: 'Azure server',
        host: 'azure-host',
        user: 'deploy',
        port: 22,
      })
      assert.equal((await cloudVaults.resolve(azurePin)).vaultPassword, 'azure-secret')
      assert(
        !safeStorage
          .decryptString(fs.readFileSync(path.join(directory, 'cloud-providers', 'secret-vaults.bin')))
          .includes('azure-session'),
      )
      cloudVaults.lock(aws.id)
      await assert.rejects(() => cloudVaults.resolve(awsPin), /vault.locked/)
      const redirect = createVaults({
        directory: path.join(directory, 'azure-redirect'),
        safeStorage,
        authorize,
        fetch: async () => json({ value: [], nextLink: 'https://attacker.example/secrets?token=bad' }),
      })
      const redirected = await redirect.saveConnector({
        provider: 'azure',
        name: 'Blocked',
        azureVault: 'company',
        token: 'azure-session',
      })
      await assert.rejects(
        () => redirect.browse(redirected.id),
        /vault.invalid/,
        'never forward bearer credentials to an Azure nextLink on another origin',
      )
      let releaseRead, startedRead
      const started = new Promise(resolve => {
          startedRead = resolve
        }),
        gate = new Promise(resolve => {
          releaseRead = resolve
        })
      const racing = createVaults({
        directory: path.join(directory, 'race'),
        safeStorage,
        authorize,
        fetch: async () => {
          startedRead()
          await gate
          return json({ data: { data: { password: 'must-not-be-used' } } })
        },
      })
      const raceConnector = await racing.saveConnector({
        provider: 'hashicorp',
        name: 'Race',
        url: 'https://vault.test',
        token: 'token',
      })
      const previewRace = racing.preview(raceConnector.id, 'entry')
      await started
      racing.lock(raceConnector.id)
      releaseRead()
      await assert.rejects(() => previewRace, /vault.locked/, 'locking invalidates a secret request already in flight')
      const capped = createVaults({
        directory: path.join(directory, 'limit'),
        safeStorage,
        authorize,
        fetch: async () => new Response('{}', { headers: { 'content-length': String(3 * 1024 * 1024) } }),
      })
      const cappedConnector = await capped.saveConnector({
        provider: 'hashicorp',
        name: 'Limit',
        url: 'https://vault.test',
        token: 'token',
      })
      await assert.rejects(() => capped.browse(cappedConnector.id), /vault.limit/)
      assert(
        cliCalls.some(call => /bw(?:\.exe)?$/.test(call.file) && call.args[0] === 'sync'),
        'sync before reading Bitwarden data',
      )
      assert(
        cliCalls.filter(call => /op(?:\.exe)?$/.test(call.file)).every(call => call.env.OP_CACHE === 'false'),
        'disable 1Password CLI cache',
      )
      const unsafe = createVaults({
        directory: path.join(directory, 'unsafe'),
        safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' },
        fetch,
        authorize,
      })
      assert.deepEqual(unsafe.pins(), [], 'community mode works without keychain when no vault is configured')
      await assert.rejects(
        () =>
          unsafe.saveConnector({
            provider: 'hashicorp',
            name: 'Unsafe',
            url: 'https://vault.test',
            token: 'x',
            rememberToken: true,
          }),
        /vault.storage/,
      )
      console.log(
        'secret vaults: scopes, five providers, credential rotation, encrypted storage, runtime sessions, locks, authorization gates, host fingerprints and sanitized failures ok',
      )
    } finally {
      fs.rmSync(directory, { recursive: true, force: true })
    }
  })()
})

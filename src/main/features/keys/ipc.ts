// SSH keys: the keys Cyberdog made or imported, the private keys of this computer, a server's authorized_keys.
import fs from 'node:fs'
import os from 'node:os'
import path, { posix } from 'node:path'
import { shell } from 'electron'
import { utils as sshUtils } from 'ssh2'
import type { AuthorizedKey, LocalKey, PrivateKeyInfo } from '@shared/ops/types'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { call, exec } from '../../core/shell'
import { UNSUPPORTED_KEY_TYPE } from '../../core/ssh-connector'
import { stat } from '../files/sftp'
import * as localSshKeys from './local-ssh-keys'
import * as sshKeys from './ssh-keys'

const MAX_AUTHORIZED_KEYS = 2 * 1024 * 1024
const MAX_PASSPHRASE = 1024
/** SFTP's "no such file" */
const NO_SUCH_FILE = 2

async function remoteKeys(ctx: AppContext, connId: string): Promise<{ path: string; items: AuthorizedKey[] }> {
  const files = ctx.connections.files(connId)
  const file = posix.join(await call<string>(files, 'realpath', '.'), '.ssh/authorized_keys')
  try {
    if ((await stat(files, file)).size > MAX_AUTHORIZED_KEYS) throw new Error('authorized_keys exceeds 2 MB')
    const contents = await call<Buffer>(files, 'readFile', file)
    return { path: file, items: sshKeys.parseAuthorizedKeys(String(contents)) as AuthorizedKey[] }
  } catch (error) {
    if ((error as { code?: unknown }).code === NO_SUCH_FILE) return { path: file, items: [] }
    throw error
  }
}

type KeyStore = () => ReturnType<typeof sshKeys.createKeyStore>

function registerLocalKeys(ctx: AppContext, store: KeyStore): void {
  const { app, platform, window } = ctx
  const containerKeys = () => path.join(app.getPath('userData'), 'keys')
  const list = () => store().list() as LocalKey[]
  handle('keys:list', list)
  handle('keys:available', () => localSshKeys.listPrivateKeys(os.homedir(), [containerKeys()]) as PrivateKeyInfo[])
  // the sandboxed build keeps a copy of the chosen key in its container
  handle('keys:choose', async () => {
    const r = await window.showOpenDialog({
      properties: ['openFile', 'showHiddenFiles'],
      defaultPath: path.join(app.getPath('home'), '.ssh'),
    })
    const file = r.filePaths[0]
    if (r.canceled || !file) return null
    const info = localSshKeys.readPrivateKey(file).info
    return (platform.isMas ? localSshKeys.copyIntoContainer(info.path, containerKeys()).info : info) as PrivateKeyInfo
  })
  handle('keys:generate', async options => {
    const key = await store().generate(options)
    if (options.passphrase) ctx.ssh.passphrases.set(key.privatePath, options.passphrase)
    return list()
  })
  handle('keys:import', async () => {
    const r = await window.showOpenDialog({
      properties: ['openFile'],
      defaultPath: path.join(os.homedir(), '.ssh'),
      filters: [{ name: 'SSH public key', extensions: ['pub'] }],
    })
    const file = r.filePaths[0]
    if (r.canceled || !file) return null
    store().importPublic(file)
    return list()
  })
  handle('keys:reveal', keyId => shell.showItemInFolder(store().get(keyId).publicPath))
}

function registerServerKeys(ctx: AppContext, store: KeyStore): void {
  const { extension, servers, t } = ctx
  handle('keys:remote', connId => remoteKeys(ctx, connId))
  handle('keys:install', async (connId, keyId) => {
    const key = store().get(keyId)
    const result = await exec(ctx.connections.shell(connId).client, 'sh -s', {
      input: sshKeys.installScript(key.publicKey),
    })
    if (result.code !== 0) throw new Error(result.out || 'Public key installation failed')
    return { exists: result.out.trim() === 'EXISTS' }
  })
  // the server now signs in with this key
  handle('keys:use', async (serverId, keyId) => {
    const key = store().get(keyId)
    if (!key.hasPrivate) throw new Error(t('keys.no_private'))
    const server = await servers.resolve(serverId)
    if (server.vaultId) throw new Error('extension_managed')
    if (extension.owns(server.id))
      return extension.saveServer({ ...server, authMode: 'key', key: key.privatePath, syncCredentials: false })
    Object.assign(server, { key: key.privatePath, authMode: 'key' })
    delete server.pass
    delete server.keyData
    ctx.config.persistServers()
    return servers.list()
  })
  // the passphrase is kept for this session only, once it opens the key
  handle('keys:unlock', async (serverId, passphrase) => {
    const server = await servers.resolve(serverId)
    if (typeof passphrase !== 'string' || passphrase.length > MAX_PASSPHRASE) throw new Error(t('keys.unlock_failed'))
    const auth = await extension.connectionAuth(server)
    const privateKey = auth?.privateKey || (server.key && fs.readFileSync(server.key))
    if (!privateKey) throw new Error(t('keys.unlock_failed'))
    const parsed = sshUtils.parseKey(privateKey, passphrase)
    if (parsed instanceof Error)
      throw new Error(t(UNSUPPORTED_KEY_TYPE.test(parsed.message) ? 'keys.unsupported_type' : 'keys.unlock_failed'))
    ctx.ssh.passphrases.set(server.key || 'cloud:' + server.id, passphrase)
  })
}

export function registerKeys(ctx: AppContext): void {
  // keys made or imported by Cyberdog: the files in ~/.ssh/cyberdog, their names in userData
  const store: KeyStore = () =>
    sshKeys.createKeyStore(
      path.join(os.homedir(), '.ssh', 'cyberdog'),
      path.join(ctx.app.getPath('userData'), 'ssh-keys.json'),
    )
  registerLocalKeys(ctx, store)
  registerServerKeys(ctx, store)
}

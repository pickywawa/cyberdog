// Opening file connections: a saved server (SSH or a storage back-end) or this computer (the local pane).
import crypto from 'node:crypto'
import os from 'node:os'
import { clipboard, shell } from 'electron'
import type { OpenedConnection } from '@shared/files/types'
import type { StoredServer } from '@shared/servers/types'
import serverType from '../../../shared/servers/server-type'
import type { AppContext } from '../../core/app-context'
import type { FileAccess, LocalDisk, SshClient } from '../../core/connections'
import { decryptSecret, encryptSecret, keychainAvailable } from '../../core/secrets'
import { call } from '../../core/shell'
import localStorage from '../storage/local-storage'
import objectStorage from '../storage/object-storage'

const LOCAL_SERVER = { id: 'local', type: 'local', name: 'Local', host: '', port: 0 } as StoredServer

/** Where a transfer endpoint lives: an open connection, a server to open again, or this computer's disk. */
export interface EndpointRef {
  disk?: boolean
  connId?: string
  serverId?: string
}

interface DeviceCode {
  userCode: string
  url: string
}

export class FileConnections {
  constructor(private readonly ctx: AppContext) {}

  /** Opens a saved server and registers the connection; SSH connections go away when they close. */
  async open(serverId: string): Promise<OpenedConnection> {
    const { extension, servers } = this.ctx
    const ticket = extension.beginConnection?.(serverId)
    let client: SshClient | undefined
    try {
      const server = await servers.resolve(serverId)
      if (!serverType.isShell(server)) return await this.openStorage(server, serverId)
      client = await this.ctx.ssh.connect(server, { ticket })
      const sftp = await call<FileAccess>(client, 'sftp')
      const home = await call<string>(sftp, 'realpath', '.')
      const id = crypto.randomUUID()
      this.ctx.connections.add(id, { client, sftp, server, connectMs: client.connectMs })
      client.on('close', () => this.ctx.connections.drop(id))
      return { id, home }
    } catch (error) {
      client?.end()
      throw error
    } finally {
      extension.endConnection?.(ticket)
    }
  }

  /** The local file system: '/' is the root, or the list of drives on Windows. */
  openLocal(): OpenedConnection {
    const id = crypto.randomUUID()
    const disk = localStorage.local() as LocalDisk
    this.ctx.connections.add(id, {
      sftp: objectStorage.sftpOver(disk) as FileAccess,
      server: LOCAL_SERVER,
      local: disk,
    })
    const home = os.homedir().replace(/\\/g, '/')
    return { id, home: /^[A-Za-z]:/.test(home) ? '/' + home : home }
  }

  /** The file access of an endpoint now: its connection if still open, another one to the same server, or a new one. */
  async resolve(ref: EndpointRef): Promise<FileAccess | null> {
    if (ref.disk) return null
    const { connections } = this.ctx
    let id = ref.connId && connections.get(ref.connId)?.sftp ? ref.connId : connections.findOpen(ref.serverId ?? '')
    id ??= ref.serverId === 'local' ? this.openLocal().id : (await this.open(ref.serverId ?? '')).id
    ref.connId = id
    return connections.files(id)
  }

  private async openStorage(server: StoredServer, serverId: string): Promise<OpenedConnection> {
    const started = Date.now()
    const sftp = (await objectStorage.open(server, decryptSecret(server.pass), {
      token: decryptSecret(server.token),
      proxyPass: decryptSecret(server.proxyPass),
      onDeviceCode: (code: DeviceCode) => this.showDeviceCode(code),
      openUrl: (url: string) => shell.openExternal(url),
      onRefreshToken: (token: string) => this.saveRefreshToken(serverId, token),
    })) as FileAccess
    const id = crypto.randomUUID()
    this.ctx.connections.add(id, { sftp, server, connectMs: Date.now() - started })
    return { id, home: '/' }
  }

  /** Cloud drives renew their sign-in: the new refresh token replaces the saved one. */
  private saveRefreshToken(serverId: string, token: string): void {
    const server = this.ctx.config.servers.find(s => s.id === serverId)
    if (!server || !keychainAvailable()) return
    server.pass = encryptSecret(token, this.ctx.t('err.keychain'))
    this.ctx.config.persistServers()
  }

  /** Entra ID device sign-in: show the code, open the Microsoft page; the connection resumes once signed in. */
  private showDeviceCode({ userCode, url }: DeviceCode): void {
    const { t, window } = this.ctx
    clipboard.writeText(userCode)
    shell.openExternal(url).catch(() => {})
    window
      .showMessageBox({
        type: 'info',
        buttons: ['OK'],
        message: t('azure.device_title'),
        detail: t('azure.device_msg', { code: userCode, url }),
      })
      .catch(() => {})
  }
}

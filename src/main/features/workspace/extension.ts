// The workspace extension (index.js: Cyberdog account, teams, secret vaults, bastions) and what it gets from the
// core. Its channels only answer the application's own page.
import { pathToFileURL } from 'node:url'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { Client, utils as sshUtils } from 'ssh2'
import type { AppContext } from '../../core/app-context'
import type { WorkspaceExtension } from '../../core/extension'
import paths from '../../core/paths'
import { allActions } from '../actions/ipc'
import localSshKeys from '../keys/local-ssh-keys'
import { allGroups, allPaths } from '../servers/ipc'
import serverOptions from '../servers/server-options'
import workspace from './index'

export type AccountChannel = (channel: string, handler: (...args: unknown[]) => unknown) => void

/** Answers only the main frame of the window, showing the application's own page. */
export function accountChannel(ctx: AppContext): AccountChannel {
  const expected = pathToFileURL(paths.rendererIndex()).href
  const allowed = (event: IpcMainInvokeEvent) => {
    const win = ctx.window.current
    return (
      !!win &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame &&
      event.senderFrame.url.split(/[?#]/)[0] === expected
    )
  }
  return (channel, handler) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!allowed(event)) throw new Error('access_denied')
      return handler(...args)
    })
}

/** The extension reads and replaces the configuration lists through these accessors. */
function configAccess(ctx: AppContext) {
  const { config } = ctx
  return {
    get servers() {
      return config.servers
    },
    set servers(value) {
      config.servers = value
    },
    persist: () => config.persistServers(),
    get groups() {
      return config.groups
    },
    set groups(value) {
      config.groups = value
    },
    saveGroups: () => config.persistGroups(),
    get actions() {
      return config.actions
    },
    set actions(value) {
      config.actions = value
    },
    persistActions: () => config.persistActions(),
    get savedPaths() {
      return config.savedPaths
    },
    set savedPaths(value) {
      config.savedPaths = value
    },
    writePaths: () => config.persistPaths(),
  }
}

export function createWorkspaceExtension(ctx: AppContext, accountIPC: AccountChannel): WorkspaceExtension {
  // Object.assign keeps the accessors of its target (a spread would copy the lists as they are now)
  const deps = Object.assign(configAccess(ctx), {
    accountIPC,
    send: ctx.window.sendUntyped,
    conns: ctx.connections,
    pendingVaultClients: ctx.ssh.pending,
    list: () => ctx.servers.list(),
    t: ctx.t,
    serverOptions: serverOptions.serverOptions,
    readPrivateKey: localSshKeys.readPrivateKey,
    keyPassphrase: (id: string) => ctx.ssh.passphrases.get(id),
    ssh: { Client, utils: sshUtils },
    credentials: (server: Parameters<AppContext['ssh']['credentials']>[0]) => ctx.ssh.credentials(server),
    allGroups: () => allGroups(ctx),
    allActions: () => allActions(ctx),
    allPaths: () => allPaths(ctx),
  })
  return workspace.createExtension(deps) as unknown as WorkspaceExtension
}

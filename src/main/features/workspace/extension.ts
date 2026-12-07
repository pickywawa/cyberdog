// The workspace extension (extension/: Cyberdog account, teams, secret vaults, bastions) and what it gets from the
// core. Its channels only answer the application's own page (account-channel.ts).
import { app, net, safeStorage } from 'electron'
import { Client, utils as sshUtils } from 'ssh2'
import type { AppContext } from '../../core/app-context'
import type { WorkspaceExtension } from '../../core/extension'
import { allActions } from '../actions/ipc'
import * as localSshKeys from '../keys/local-ssh-keys'
import { allGroups, allPaths } from '../servers/ipc'
import * as serverOptions from '../servers/server-options'
import type { AccountChannel } from './account-channel'
import { createExtension } from './extension/create-extension'
import type { ExtensionDeps, ExtensionHost } from './extension/workspace-state'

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

/** where secrets are kept and how the network is reached */
const electronHost = (): ExtensionHost => ({
  userData: app.getPath('userData'),
  safeStorage,
  fetch: (url, init) => net.fetch(url, init as RequestInit),
  onQuit: close => app.on('before-quit', close),
})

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
    host: electronHost(),
  })
  return createExtension(deps as unknown as ExtensionDeps)
}

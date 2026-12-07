// The composition root: the services every feature shares, then the features themselves.
import fs from 'node:fs'
import { app, powerMonitor } from 'electron'
import type { AppContext, Platform } from './core/app-context'
import { ConfigState } from './core/config-state'
import { ConnectionRegistry } from './core/connections'
import type { WorkspaceExtension } from './core/extension'
import { translator } from './core/i18n'
import { ServerDirectory } from './core/server-directory'
import { SettingsStore } from './core/settings-store'
import { SshConnector } from './core/ssh-connector'
import { WindowHost } from './core/window-host'
import { registerActions } from './features/actions/ipc'
import { registerCertificates } from './features/certificates/ipc'
import { registerConfigTransfer } from './features/config-transfer/ipc'
import { registerDatabases } from './features/databases/ipc'
import { registerDocker } from './features/docker/ipc'
import { registerEditor } from './features/editor/ipc'
import { registerFiles } from './features/files/ipc'
import { registerHealth } from './features/health/ipc'
import { registerKeys } from './features/keys/ipc'
import { registerKube } from './features/kube/ipc'
import { registerLogs } from './features/logs/ipc'
import { registerNotifications } from './features/notifications/ipc'
import { registerProcesses } from './features/processes/ipc'
import { registerSchedules } from './features/schedules/ipc'
import { registerServerFeatures } from './features/servers/ipc'
import { applyNativeTheme, registerSettingsFeatures } from './features/settings/ipc'
import { registerSync } from './features/sync/ipc'
import { registerTerminals } from './features/terminal/ipc'
import { registerTransfers } from './features/transfers/ipc'
import { registerTunnels } from './features/tunnels/ipc'
import { registerUpdates } from './features/updates/ipc'
import * as smbStorage from './features/storage/smb-storage'
import { accountChannel } from './features/workspace/account-channel'
import { registerInviteLinks } from './features/workspace/invite-links'
import { createWorkspaceExtension } from './features/workspace/extension'

export function createContext(platform: Platform): AppContext {
  const userData = app.getPath('userData')
  const window = new WindowHost()
  const settings = new SettingsStore(userData, platform.isMas)
  const t = translator(() => settings.current.lang)
  const config = new ConfigState({
    root: () => settings.configRoot,
    userData,
    isCustom: () => !!settings.current.configPath.trim(),
    check: () => settings.checkConfigRoot(t('config.unavailable')),
  })
  const servers = new ServerDirectory(config, t)
  const connections = new ConnectionRegistry(window, () => t('err.lost'))
  const ctx: AppContext = {
    app,
    platform,
    window,
    settings,
    config,
    servers,
    connections,
    t,
    extension: undefined as unknown as WorkspaceExtension,
    ssh: new SshConnector({
      extension: () => ctx.extension,
      t,
      persistServers: () => config.persistServers(),
      isMas: platform.isMas,
      isWin: platform.isWin,
      agentForward: serverId => settings.forwardsAgentTo(serverId),
    }),
  }
  return ctx
}

/** Teams, vaults and updates are checked again every six hours. */
const REFRESH_INTERVAL = 6 * 60 * 60 * 1000

/** What the application lifecycle (index.ts) needs from the features. */
export interface Features {
  onReady(): void
  onWindowLoaded(): void
  onQuit(): void
  receiveInvite(argv: string[]): void
}

function registerOperations(ctx: AppContext) {
  registerHealth(ctx)
  registerProcesses(ctx)
  registerSchedules(ctx)
  registerCertificates(ctx)
  registerKeys(ctx)
  registerDocker(ctx)
  registerKube(ctx)
  registerDatabases(ctx)
  registerActions(ctx)
  registerNotifications(ctx)
  return registerLogs(ctx)
}

export function registerFeatures(ctx: AppContext): Features {
  const accountIPC = accountChannel(ctx)
  ctx.extension = createWorkspaceExtension(ctx, accountIPC)
  ctx.servers.extension = ctx.extension
  const serverFeatures = registerServerFeatures(ctx)
  const files = registerFiles(ctx, serverId => sync.serverOpened(serverId))
  const transfers = registerTransfers(ctx, files.connections)
  const sync = registerSync(ctx, transfers, files.connections)
  registerEditor(ctx)
  const terminals = registerTerminals(ctx)
  const logFavorites = registerOperations(ctx)
  registerConfigTransfer(ctx)
  const updates = registerUpdates(ctx)
  const applySettings = () => {
    updates.updater.setAutoDownload(ctx.settings.current.autoDownload)
    transfers.transfers.setLimit(ctx.settings.current.maxTransfers)
  }
  const loadConfiguration = () => {
    ctx.config.loadAll()
    logFavorites.load()
  }
  registerSettingsFeatures(ctx, { configRootChanged: loadConfiguration, applied: applySettings })
  const tunnels = registerTunnels(ctx)
  serverFeatures.setTunnelRemover(serverId => tunnels.removeServer(serverId))
  const invites = registerInviteLinks({
    app: ctx.app,
    accountIPC,
    send: ctx.window.sendUntyped,
    getWindow: () => ctx.window.current ?? null,
  })
  return {
    onReady() {
      // shares left mounted by a crash
      if (!ctx.platform.isMas) smbStorage.cleanupStaleMounts().catch(() => {})
      // watch events may have been missed while asleep
      powerMonitor.on('resume', () => sync.rescanAll())
      ctx.settings.load(ctx.app.getLocale().slice(0, 2))
      applySettings()
      applyNativeTheme(ctx.settings.current.theme)
      updates.recordLaunch()
      setInterval(() => ctx.extension.refresh().catch(() => {}), REFRESH_INTERVAL).unref()
      loadConfiguration()
    },
    onWindowLoaded() {
      const { configPath } = ctx.settings.current
      if (configPath && !fs.existsSync(configPath)) ctx.window.send('toast', ctx.t('config.unavailable'), true, 10000)
      if (ctx.config.pathsLoadError) ctx.window.send('toast', ctx.t('config.paths_error'), true, 10000)
      updates.updater.check()
      setInterval(() => updates.updater.check(), REFRESH_INTERVAL).unref()
    },
    onQuit() {
      sync.close()
      terminals.close()
      ctx.connections.closeAll()
      files.dragCache.clear()
    },
    receiveInvite: argv => invites.fromArgs(argv),
  }
}

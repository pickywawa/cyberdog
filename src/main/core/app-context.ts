// What every feature of the main process receives: the services, the configuration and the open connections.
import type { App } from 'electron'
import type { ConfigState } from './config-state'
import type { ConnectionRegistry } from './connections'
import type { WorkspaceExtension } from './extension'
import type { Translate } from './i18n'
import type { ServerDirectory } from './server-directory'
import type { SettingsStore } from './settings-store'
import type { SshConnector } from './ssh-connector'
import type { WindowHost } from './window-host'

export interface Platform {
  isMac: boolean
  isWin: boolean
  /** the sandboxed Mac App Store edition */
  isMas: boolean
}

export interface AppContext {
  app: App
  platform: Platform
  window: WindowHost
  settings: SettingsStore
  config: ConfigState
  servers: ServerDirectory
  connections: ConnectionRegistry
  ssh: SshConnector
  extension: WorkspaceExtension
  t: Translate
}

/** A feature registers its IPC handlers; it may return what other features need from it. */
export type Feature<T = void> = (context: AppContext) => T

// The IPC contract between the interface and the main process: every channel, its arguments and its answer.
// The main process registers handlers against it, the preload only lets these channels through, and the interface
// calls them with checked types.
/* eslint-disable max-params -- a few channels keep the positional arguments they always had (connection, paths…) */
import type {
  ArchiveFormat,
  ChmodScope,
  CommandOutput,
  DirectoryListing,
  EditorReadResult,
  EditorWriteResult,
  FileAttributes,
  OpenedConnection,
  Ownership,
  PasteMode,
  PasteResult,
  SearchHit,
  SelectionInfo,
} from '../files/types'
import type {
  ActionRun,
  ActionVars,
  AuthorizedKey,
  CertificateScan,
  CertificateScanOptions,
  DbDiscovery,
  DbLogin,
  DbLogSource,
  DbResult,
  DbRunOptions,
  DockerAction,
  DockerContainer,
  DockerImage,
  DockerInspection,
  HealthReport,
  PackageManager,
  PackageUpdates,
  KeyGeneration,
  KubeInfo,
  KubeList,
  KubeQuery,
  LocalKey,
  LogFavorite,
  LogLine,
  LogSpec,
  PrivateKeyInfo,
  ScheduleEdit,
  ScheduleSnapshot,
  ServiceAction,
  ServiceUnit,
  TaskRef,
  TimerAction,
} from '../ops/types'
import type {
  AssetDraft,
  Group,
  GroupPatch,
  PublicServer,
  QuickAction,
  SavedPath,
  ServerDraft,
  ServerPatch,
} from '../servers/types'
import type {
  Changelog,
  ConfigStatus,
  ExternalApp,
  SessionTab,
  Settings,
  SettingsPatch,
  UpdateState,
} from '../settings/types'
import type {
  ConflictAnswer,
  ConflictQuestion,
  PaneComparison,
  SyncComparison,
  SyncResult,
  SyncPairDraft,
  SyncPairView,
  TransferOptions,
  TransferPriority,
  TransferView,
} from '../transfers/types'
import type { ObservedSnapshot, ProcessIdentity } from '../processes/processes'
import type {
  AccountState,
  BastionChallenge,
  ImportPreview,
  ImportResult,
  ImportSource,
  Payload,
  TunnelDraft,
  TunnelList,
  TunnelStatus,
  VaultConnectorInfo,
  VaultItem,
} from '../workspace/types'

export type ConfigCatalog = { groups: Group[]; servers: PublicServer[]; actions: QuickAction[]; paths: SavedPath[] }

/** Requests: ipcRenderer.invoke(channel, ...args) -> Promise<result>. */
export interface InvokeContract {
  // application
  'app:version': () => string
  'app:downloads': () => string
  'app:changelog': () => Changelog
  'app:update:status': () => UpdateState
  'app:update:action': () => void
  'app:update:download': () => void
  'apps:list': () => ExternalApp[]
  'apps:pick': () => string | undefined
  'link:open': (url: string) => void
  // settings and session
  'settings:get': () => Settings
  'settings:set': (patch: SettingsPatch) => Settings
  'settings:config-status': (dir: string) => ConfigStatus
  'settings:pick-config': () => string | null
  'session:get': () => SessionTab[]
  // servers, groups, saved paths, quick actions
  'servers:list': () => PublicServer[]
  'servers:save': (draft: ServerDraft) => PublicServer[]
  'servers:delete': (id: string) => PublicServer[]
  'servers:reorder': (ids: string[]) => PublicServer[]
  'servers:update': (id: string, patch: ServerPatch) => PublicServer[]
  'groups:list': () => Group[]
  'groups:save': (draft: AssetDraft) => Group[]
  'groups:update': (id: string, patch: GroupPatch) => Group[]
  'groups:reorder': (ids: string[]) => Group[]
  'groups:delete': (id: string) => { groups: Group[]; servers: PublicServer[] }
  'paths:list': () => SavedPath[]
  'paths:save': (draft: AssetDraft & { path?: string; serverId?: string }) => SavedPath[]
  'paths:delete': (id: string) => SavedPath[]
  'actions:list': () => QuickAction[]
  'actions:save': (draft: AssetDraft & { script?: string; serverId?: string }) => QuickAction[]
  'actions:delete': (id: string) => QuickAction[]
  'actions:exportZip': () => { path: string; count: number } | null
  'actions:importZip': () => { actions: QuickAction[]; added: number } | null
  /** a shared action is sent by id with the script reviewed: the main process checks it did not change */
  'action:run': (
    connId: string,
    script: string | { id: string; expectedScript: string },
    vars?: ActionVars,
  ) => ActionRun
  // configuration bundles and imports
  'config:catalog': () => ConfigCatalog
  'config:export': (selection: Payload) => { path: string; count: number } | null
  'config:import': () => (ConfigCatalog & { added: Record<string, number>; skipped: number }) | null
  'import:sources': () => ImportSource[]
  'import:preview': (id: string, options?: Payload) => ImportPreview
  'import:apply': (token: string, indices: number[]) => ImportResult
  // connections and files
  'files:open': (serverId: string) => OpenedConnection
  'files:openLocal': () => OpenedConnection
  'conn:close': (connId: string) => void
  'sftp:list': (connId: string, dir: string | null, known?: boolean) => DirectoryListing
  'sftp:mkdir': (connId: string, path: string) => void
  'sftp:touch': (connId: string, path: string) => void
  'sftp:rename': (connId: string, from: string, to: string) => void
  'sftp:rm': (connId: string, paths: string[]) => void
  'sftp:chmod': (connId: string, path: string, mode: string) => void
  'sftp:ownership': (connId: string, path: string) => Ownership
  'sftp:attributes': (connId: string, path: string, attributes: FileAttributes) => void
  'sftp:download': (connId: string, paths: string[], options?: TransferOptions) => string | null
  'sftp:upload': (connId: string, locals: string[], dir: string, options?: TransferOptions) => boolean
  'sftp:edit': (connId: string, remote: string, appPath?: string) => void
  'sftp:extract': (connId: string, file: string, toFolder: boolean) => void
  'sftp:compress': (connId: string, dir: string, names: string[], format: ArchiveFormat, out: string) => void
  'storage:link': (connId: string, path: string, seconds: number) => string
  'files:kind': (connId: string, path: string) => 'dir' | 'file' | null
  'files:reveal': (path: string) => void
  'files:openInSystem': (serverId: string, path?: string) => void
  'files:fetch': (connId: string, paths: string[]) => string[]
  'files:pick': (kind?: 'dir' | 'file' | 'any') => string[]
  'files:paste': (from: string, paths: string[], to: string, dir: string, mode: PasteMode) => PasteResult
  'files:info': (connId: string, paths: string[]) => SelectionInfo
  'files:symlink': (connId: string, target: string, link: string) => void
  'files:chmod-recursive': (connId: string, root: string, mode: string, scope: ChmodScope, owner: number | null) => void
  'search:find': (connId: string, base: string, query: string, scope: 'here' | 'all') => SearchHit[]
  'drag:prepare': (connId: string, paths: string[]) => string[]
  // built-in editor
  'editor:read': (connId: string, path: string) => EditorReadResult
  'editor:write': (
    connId: string,
    path: string,
    text: string,
    encoding: string,
    seen: number,
    force?: boolean,
  ) => EditorWriteResult
  'editor:config': (connId: string, path: string, profileId: string, action: string) => CommandOutput
  // transfers and synchronized folders
  'transfers:list': () => TransferView[]
  'transfers:cancel': (id: string) => void
  'transfers:pause': (id: string) => void
  'transfers:resume': (id: string) => boolean
  'transfers:retry-failed': () => void
  'transfers:start-all': () => void
  'transfers:priority': (id: string, priority: TransferPriority) => void
  'transfers:move': (id: string, delta: number) => void
  'transfers:clear': (id?: string) => TransferView[]
  'transfer:conflict-answer': (id: string, answer: ConflictAnswer) => void
  'transfer:copyToServer': (connId: string, paths: string[], serverId: string, dir: string) => boolean
  'sync:list': (serverId?: string) => SyncPairView[]
  'sync:pick-local': (current?: string) => string | null
  'sync:save': (pair: SyncPairDraft) => SyncPairView
  'sync:remove': (id: string) => void
  'sync:compare': (target: string | PaneComparison) => SyncComparison
  'sync:apply': (token: string, rels: string[], options?: { watch?: boolean }) => SyncResult
  'sync:watch': (id: string, on: boolean) => void
  // terminals
  'term:open': (id: string, serverId: string, cols: number, rows: number, cwd?: string) => void
  'lterm:available': () => boolean
  'lterm:open': (id: string, cols: number, rows: number, cwd?: string) => Payload
  'termlog:folder': () => string
  'termlog:pick-folder': () => string | null
  'termlog:file': (id: string) => string | null
  'termlog:start': (id: string) => string
  'termlog:read': (file: string, from: number) => { text: string; size: number; reset: boolean }
  'termlog:watch': (file: string) => void
  'termlog:unwatch': (file: string) => void
  // server operations
  'health:check': (connId: string) => HealthReport
  'svc:list': (connId: string) => ServiceUnit[]
  'pkg:check': (connId: string) => PackageUpdates
  'pkg:upgrade': (connId: string, manager: PackageManager) => void
  'svc:action': (connId: string, unit: string, action: ServiceAction) => void
  'process:list': (connId: string) => ObservedSnapshot
  'process:details': (connId: string, process: ProcessIdentity) => string
  'process:signal': (connId: string, process: ProcessIdentity, signal: string) => void
  'sched:list': (connId: string) => ScheduleSnapshot
  'sched:edit': (connId: string, op: ScheduleEdit) => void
  'sched:run': (connId: string, ref: TaskRef) => CommandOutput
  'sched:timer': (connId: string, unit: string, action: TimerAction) => void
  'cert:scan': (connId: string, options?: CertificateScanOptions) => CertificateScan
  'cert:renew': (connId: string, fingerprint: string, sudo?: boolean) => { out: string }
  'keys:remote': (connId: string) => { path: string; items: AuthorizedKey[] }
  'keys:available': () => PrivateKeyInfo[]
  'keys:choose': () => PrivateKeyInfo | null
  'keys:list': () => LocalKey[]
  'keys:generate': (options: KeyGeneration) => LocalKey[]
  'keys:import': () => LocalKey[] | null
  'keys:install': (connId: string, keyId: string) => { exists: boolean }
  'keys:use': (serverId: string, keyId: string) => PublicServer[]
  'keys:unlock': (serverId: string, passphrase: string) => void
  'keys:reveal': (keyId: string) => void
  'log:start': (connId: string, spec: LogSpec) => string
  'log:stop': (streamId: string) => void
  'favs:list': () => LogFavorite[]
  'favs:save': (favorite: Partial<LogFavorite>) => LogFavorite[]
  'favs:delete': (id: string) => LogFavorite[]
  'docker:list': (connId: string) => DockerContainer[]
  'docker:images': (connId: string) => DockerImage[]
  'docker:inspect': (connId: string, kind: 'image' | 'container', target: string) => DockerInspection
  'docker:action': (connId: string, target: string, action: DockerAction) => void
  'docker:recreate': (connId: string, target: string) => void
  'kube:info': (connId: string) => KubeInfo
  'kube:namespaces': (connId: string, query?: KubeQuery) => string[]
  'kube:list': (connId: string, query: KubeQuery) => KubeList
  'kube:text': (connId: string, query: KubeQuery) => string
  'kube:action': (connId: string, query: KubeQuery) => string
  'db:discover': (connId: string) => DbDiscovery
  'db:login': (connId: string, instanceId: string, login: DbLogin | null) => void
  'db:op': (connId: string, instanceId: string, op: string, args?: Payload) => Payload
  'db:run': (connId: string, instanceId: string, text: string, options?: DbRunOptions) => DbResult
  'db:backup': (connId: string, instanceId: string, db: string | null) => { path: string; size: number }
  'db:log': (connId: string, instanceId: string) => DbLogSource
  // tunnels
  'tunnels:list': () => TunnelList
  'tunnels:save': (draft: TunnelDraft) => TunnelList
  'tunnels:delete': (id: string) => TunnelList
  'tunnels:start': (id: string) => TunnelStatus
  'tunnels:stop': (id: string) => TunnelStatus[]
  // account, teams, vaults, bastions, invitations (workspace extension)
  'account:sign-in': (value: Payload) => AccountState
  'account:sign-up': (value: Payload) => AccountState
  'account:verify-code': (value: Payload) => AccountState
  'account:resend-code': () => AccountState
  'account:cancel-pending': () => AccountState
  'account:sign-out': () => AccountState
  'account:delete': () => AccountState
  'teams:status': () => Payload
  'teams:refresh': () => Payload
  'teams:action': (action: string, payload?: Payload) => Payload
  'vaults:list': () => VaultConnectorInfo[]
  'vaults:save': (value: Payload) => Payload
  'vaults:remove': (id: string) => Payload
  'vaults:unlock': (id: string, token?: string) => Payload
  'vaults:lock': (id: string) => Payload
  'vaults:browse': (id: string) => VaultItem[]
  'vaults:preview': (id: string, itemId: string) => Payload
  'vaults:pin': (value: Payload) => PublicServer[]
  'vaults:unpin': (id: string) => PublicServer[]
  'bastions:test': (draft: Payload, attemptId: string) => Payload
  'bastions:respond': (id: string, value: unknown) => void
  'bastions:cancel': (id: string) => void
  'bastions:cancel-server': (serverId: string) => void
  'bastions:forget-trust': (id: string, confirmation: unknown) => Payload
  'invite:take': () => string | null
}

/** One-way messages from the interface: ipcRenderer.send(channel, ...args). */
export interface SendContract {
  'session:update': (tabs: SessionTab[]) => void
  'term:write': (id: string, data: string) => void
  'app:notify': (title: string, body: string) => void
  'term:resize': (id: string, cols: number, rows: number) => void
  'drag:start': (files: string[]) => void
}

/** Messages from the main process: webContents.send(channel, ...args). */
export interface EventContract {
  toast: (message: string, error?: boolean, ms?: number) => void
  'app:update': (state: UpdateState) => void
  'app:open-settings': () => void
  'app:shortcuts': () => void
  'conn:closed': (connId: string) => void
  'term:data': (id: string, data: string) => void
  'termlog:changed': (file: string) => void
  'sftp:changed': (connId: string, dir: string, name: string) => void
  'transfer:update': (job: TransferView) => void
  'transfer:conflict': (question: ConflictQuestion) => void
  'sync:update': (pairs: SyncPairView[]) => void
  'log:data': (streamId: string, lines: LogLine[]) => void
  'log:end': (streamId: string, code: number | null) => void
  'servers:changed': (servers: PublicServer[]) => void
  'shared:changed': (assets: Payload) => void
  'teams:changed': (state: Payload) => void
  'vaults:changed': () => void
  'invite:received': (link: string) => void
  'tunnels:state': (state: TunnelStatus) => void
  'bastions:challenge': (challenge: BastionChallenge) => void
  'bastions:challenge-closed': (challenge: { id: string }) => void
  'bastions:progress': (progress: Payload) => void
}

export type InvokeChannel = keyof InvokeContract
export type InvokeArgs<C extends InvokeChannel> = Parameters<InvokeContract[C]>
export type InvokeResult<C extends InvokeChannel> = ReturnType<InvokeContract[C]>

export type SendChannel = keyof SendContract
export type SendArgs<C extends SendChannel> = Parameters<SendContract[C]>

export type EventChannel = keyof EventContract
export type EventArgs<C extends EventChannel> = Parameters<EventContract[C]>

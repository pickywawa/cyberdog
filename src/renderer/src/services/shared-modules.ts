// The pure modules of src/shared/ shared with the main process, typed for the interface.
import i18nModule from '@shared/i18n/i18n.js'
import workspaceI18nModule from '@shared/i18n/workspace-i18n.js'
import actionCommandsModule from '@shared/actions/action-commands.js'
import archiveModule from '@shared/files/archive.js'
import configProfilesModule from '@shared/editor/config-profiles.js'
import databasesModule from '@shared/databases/databases.js'
import editorFilesModule from '@shared/editor/editor-files.js'
import fileToolsModule from '@shared/files/file-tools.js'
import kubeModule from '@shared/kube/kube.js'
import logsModule from '@shared/logs/logs.js'
import processesModule from '@shared/processes/processes.js'
import schedulesModule from '@shared/schedules/schedules.js'
import shortcutsModule from '@shared/shortcuts/shortcuts.js'

export interface I18nCatalog {
  LANGS: Record<string, string>
  RTL: Set<string>
  D: Record<string, Record<string, string>>
  t(lang: string, key: string, vars?: Record<string, unknown>): string
}

export const i18nCatalog = i18nModule as unknown as I18nCatalog

// the texts of the account, teams, vaults and bastions are added to the catalog once
;(workspaceI18nModule as unknown as { apply(d: I18nCatalog['D']): void }).apply(i18nCatalog.D)

export interface FileFilter {
  enabled: boolean
  /** names to hide: "*.log, node_modules" */
  patterns: string
  /** hide the names starting with a dot */
  dotfiles: boolean
}

export interface FileTools {
  active(filter: FileFilter): boolean
  apply<T extends { name: string }>(entries: readonly T[], filter: FileFilter): T[]
  /** the address of a file (Copy URL); null for a storage without one */
  fileUrl(server: object, path: string): string | null
  /** the row to select after typing the start of a name, -1 for none */
  typeAhead(names: string[], query: string, current: number | null): number
}

export interface ArchiveKind {
  id: string
  /** a single compressed file (.gz), not a folder archive */
  single?: boolean
}

export interface ArchiveTools {
  kind(name: string): ArchiveKind | null
  folderName(name: string): string
  formats: string[]
  archiveName(names: string[], format: string): string
}

export interface ShortcutMatch {
  action: string
  /** the tab number of Mod+1…9 */
  n?: number
  /** Shift+arrow: the selection grows */
  extend?: boolean
}

export interface ShortcutContext {
  mac?: boolean
  /** the focus is in a text field */
  editing?: boolean
  /** the focus is in a terminal */
  terminal?: boolean
  /** the focus is outside the file list */
  elsewhere?: boolean
}

export interface Shortcuts {
  BINDINGS: ReadonlyArray<readonly [string, readonly string[], string]>
  match(event: KeyboardEvent, context: ShortcutContext): ShortcutMatch | null
  label(combo: string, mac: boolean): string
}

export interface LogTools {
  /** the level of a line without one of its own (nginx, applications, docker…) */
  levelOf(text: string): 'error' | 'warn' | 'info' | 'debug'
}

export const logTools = logsModule as unknown as LogTools

/** a process of a snapshot, as the shared model reads and observes it (shared/processes/processes.js) */
export interface ObservedProcess {
  pid: number
  ppid: number
  user: string
  /** ps state: R, S, D (blocked), Z (zombie)… */
  state: string
  rss: number
  /** seconds since it started */
  age: number
  name: string
  command: string
  ticks: number
  /** its start time in clock ticks: with the pid, its identity (a pid can be reused) */
  start: string
  service?: string
  container?: string
  /** % of one core since the previous snapshot; null on the first one */
  cpu: number | null
  alerts: Array<{ key: string; ratio?: string; seconds?: number; size?: number }>
}

export interface ObservedSnapshot {
  list: ObservedProcess[]
  uptime: number
  memTotal: number
  memUsed: number
  /** % of the whole machine since the previous snapshot */
  cpu: number | null
}

export interface ProcessSample {
  ts: number
  cpu: number | null
  rss: number
}

export interface ProcessTools {
  identity(process: Pick<ObservedProcess, 'pid' | 'start'>): string
  /** adds cpu and alerts to the processes, from the previous snapshot and the history (updated) */
  observe(
    snapshot: unknown,
    previous: ObservedSnapshot | null,
    histories: Map<string, ProcessSample[]>,
  ): ObservedSnapshot
  group(list: ObservedProcess[], mode: string): Array<{ name: string; list: ObservedProcess[] }>
}

export const processTools = processesModule as unknown as ProcessTools

/** a parsed cron schedule (@reboot has no runs) */
export interface CronSchedule {
  expr: string
  reboot?: boolean
}

export interface ScheduleTools {
  /** throws a CronError (with the field and value at fault) for an invalid expression */
  parseSchedule(expression: string): CronSchedule
  /** the next runs after a time of the server's wall clock (ms, read through the UTC getters) */
  nextRuns(schedule: CronSchedule, from: number, count?: number): number[]
  describe(schedule: CronSchedule, t: (key: string, vars?: Record<string, unknown>) => string, lang?: string): string
  CronError: new (...args: never[]) => Error & { field: number; value: string }
}

export const scheduleTools = schedulesModule as unknown as ScheduleTools
export const fileTools = fileToolsModule as unknown as FileTools
export const archiveTools = archiveModule as unknown as ArchiveTools
export const shortcuts = shortcutsModule as unknown as Shortcuts

export interface KubeShell {
  bin?: string
  sudo?: boolean
  context?: string
  namespace: string
  pod: string
  container?: string
}

export interface KubeTools {
  /** the command typed in the terminal for a shell in a pod (throws for a name kubectl would not accept) */
  execCommand(target: KubeShell): string
  /** "8029804Ki" -> bytes, null when unreadable */
  bytes(quantity: string): number | null
}

export const kubeTools = kubeModule as unknown as KubeTools

/** a value the script asks for before it runs again (cyberdog:select / input / buttons) */
export type ActionField =
  | { type: 'select'; name: string; label: string; options: Array<{ value: string; label: string }> }
  | { type: 'input'; name: string; label: string; value: string }
  | { type: 'buttons'; name: string; label: string; buttons: Array<{ value: string; label: string }> }

export interface ActionForm {
  title: string
  fields: ActionField[]
}

export interface ActionCommand {
  name: 'download' | 'open' | 'terminal' | 'refresh' | 'notify' | 'url'
  arg: string
}

export interface ActionCommands {
  COMMANDS: ReadonlyArray<ActionCommand['name']>
  /** the output without the form lines, the cyberdog: commands to run, the form asked */
  parse(out: string): { output: string; commands: ActionCommand[]; form: ActionForm | null }
}

export const actionCommands = actionCommandsModule as unknown as ActionCommands

/** a language Monaco knows: its id, the extensions and file names it colours */
export interface EditorLanguage {
  id: string
  extensions?: string[]
  filenames?: string[]
}

export interface EditorFileTools {
  /** the language of a file for its colours: a few server files are added to what the editor knows */
  languageFor(name: string, languages: EditorLanguage[]): string
}

export const editorFileTools = editorFilesModule as unknown as EditorFileTools

/** a configuration file the editor knows how to check and apply (nginx, sshd, systemd units…) */
export interface ConfigProfile {
  id: string
  name: string
  /** the action "Save and apply" runs after the test, null for none */
  apply: string | null
  /** reloading it can lock you out (sshd): asked first */
  careful?: boolean
}

export interface ConfigProblem {
  line: number
  message: string
  severity: 'error' | 'warning'
}

export interface ConfigProfiles {
  profileFor(path: string): ConfigProfile | null
  actionsOf(profile: ConfigProfile): string[]
  /** the checker's output -> the problems found in that file */
  problems(out: string, path: string): ConfigProblem[]
}

export const configProfiles = configProfilesModule as unknown as ConfigProfiles

/** a Redis database of INFO keyspace: db0 → { name: '0', keys: 12, expires: 1 } */
export interface RedisKeyspace {
  name: string
  keys?: number
  expires?: number
}

export interface DatabaseTools {
  SYSTEM_DBS: Record<'postgres' | 'mysql', string[]>
  keyspace(info: Record<string, string>): RedisKeyspace[]
  /** the commands of a Redis script, without comments */
  redisLines(text: string): string[]
  isReadRedis(line: string): boolean
  splitSql(text: string, engine: string): string[]
  isReadSql(statement: string, engine: string): boolean
  /** a name quoted for PostgreSQL ("…") or MySQL (`…`) */
  pgId(name: string): string
  myId(name: string): string
}

export const databaseTools = databasesModule as unknown as DatabaseTools

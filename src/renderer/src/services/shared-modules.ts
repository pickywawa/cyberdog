// The pure modules of src/shared/ shared with the main process, typed for the interface.
import i18nModule from '@shared/i18n/i18n.js'
import workspaceI18nModule from '@shared/i18n/workspace-i18n.js'
import databasesModule from '@shared/databases/databases.js'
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
export const shortcuts = shortcutsModule as unknown as Shortcuts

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

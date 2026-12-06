// The pure modules of src/shared/ shared with the main process, typed for the interface.
import i18nModule from '@shared/i18n/i18n.js'
import workspaceI18nModule from '@shared/i18n/workspace-i18n.js'
import archiveModule from '@shared/files/archive.js'
import fileToolsModule from '@shared/files/file-tools.js'
import logsModule from '@shared/logs/logs.js'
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
export const fileTools = fileToolsModule as unknown as FileTools
export const archiveTools = archiveModule as unknown as ArchiveTools
export const shortcuts = shortcutsModule as unknown as Shortcuts

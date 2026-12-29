// Preferences of this computer, kept in userData/settings.json (never in the shared configuration folder).
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_SETTINGS,
  MAX_SCROLLBACK,
  MIN_SCROLLBACK,
  type LaunchPreferences,
  type Settings,
  type SettingsPatch,
} from '@shared/settings/types'
import { isLanguage } from './i18n'

const MIN_FONT = 9
const MAX_FONT = 32
const MAX_SERVER_LAUNCH = 1000

/** An action reference: an id, '' (the general setting) or 'none' — never control characters. */
const isActionRef = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 100 && ![...value].some(c => c.charCodeAt(0) < 0x20)

const inRange = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max

function launchOf(value: Partial<LaunchPreferences>): LaunchPreferences {
  return {
    autoTerminal: value.autoTerminal === true,
    startAction: isActionRef(value.startAction) ? value.startAction : '',
    termAction: isActionRef(value.termAction) ? value.termAction : '',
    termLog: value.termLog === true,
    agentForward: value.agentForward === true,
  }
}

/** A folder typed in the settings: an absolute path without control characters, or '' for the default one. */
const isFolderPath = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 1024 &&
  ![...value].some(c => c.charCodeAt(0) < 0x20) &&
  (!value.trim() || path.isAbsolute(value.trim()))

/** Per server: { [serverId]: preferences }, null removes; empty preferences are not kept. */
function mergeServerLaunch(
  current: Record<string, LaunchPreferences>,
  patch: Record<string, LaunchPreferences | null>,
): Record<string, LaunchPreferences> {
  const all = new Map(Object.entries(current))
  for (const [id, value] of Object.entries(patch).slice(0, MAX_SERVER_LAUNCH)) {
    if (!id || !isActionRef(id)) continue
    const one = value ? launchOf(value) : null
    if (one && Object.values(one).some(Boolean)) all.set(id, one)
    else all.delete(id)
  }
  return Object.fromEntries(all)
}

export class SettingsStore {
  private value: Settings = { ...DEFAULT_SETTINGS }

  constructor(
    private readonly userData: string,
    private readonly isMas: boolean,
  ) {}

  get current(): Settings {
    return this.value
  }

  get file(): string {
    return path.join(this.userData, 'settings.json')
  }

  /** The folder of the servers, groups, actions and paths: a custom one, or userData. */
  get configRoot(): string {
    return this.value.configPath.trim() || this.userData
  }

  /** The folder of the terminal logs: the one chosen in the settings, or userData/terminal-logs. */
  get termLogRoot(): string {
    return (!this.isMas && this.value.termLogDir.trim()) || path.join(this.userData, 'terminal-logs')
  }

  /** Is the SSH agent of this computer forwarded to this server? */
  forwardsAgentTo(serverId: string | undefined): boolean {
    return !!serverId && this.value.serverLaunch[serverId]?.agentForward === true
  }

  /** Are the SSH terminals of this server written to a log file? */
  logsTerminalsOf(serverId: string): boolean {
    return this.value.termLog || this.value.serverLaunch[serverId]?.termLog === true
  }

  /** The custom configuration folder is on a volume that is not there (an external disk, a network share). */
  checkConfigRoot(unavailableMessage: string): void {
    if (this.value.configPath && !fs.existsSync(this.value.configPath)) throw new Error(unavailableMessage)
  }

  load(systemLanguage: string): Settings {
    this.value = { ...DEFAULT_SETTINGS, lang: isLanguage(systemLanguage) ? systemLanguage : 'en' }
    try {
      Object.assign(this.value, JSON.parse(fs.readFileSync(this.file, 'utf8')))
    } catch {
      // first launch, or an unreadable file: the defaults
    }
    if (this.isMas) Object.assign(this.value, { configPath: '', autoDownload: false, termLogDir: '' })
    if (!this.value.defaultEditor) this.value.defaultEditor = 'internal'
    this.migrateEditor()
    return this.value
  }

  /** 1.13: files open in the built-in editor, except for people who had picked an application of their own. */
  private migrateEditor(): void {
    if (this.value.editorMigrated) return
    if (this.value.defaultEditor === 'system') this.value.defaultEditor = 'internal'
    this.value.editorMigrated = true
    if (fs.existsSync(this.file)) this.trySave()
  }

  save(): void {
    fs.writeFileSync(this.file, JSON.stringify(this.value, null, 2))
  }

  trySave(): void {
    try {
      this.save()
    } catch (error) {
      console.error('Unable to save the settings:', error)
    }
  }

  assign(values: Partial<Settings>): void {
    Object.assign(this.value, values)
  }

  /** Applies the valid fields of a patch; the configuration folder is handled by the caller. */
  applyPatch(patch: SettingsPatch): void {
    const s = this.value
    if (isLanguage(patch.lang)) s.lang = patch.lang
    if (typeof patch.theme === 'string') s.theme = patch.theme
    if (typeof patch.defaultEditor === 'string') s.defaultEditor = patch.defaultEditor.trim() || 'internal'
    this.applyBooleans(patch)
    if (inRange(patch.editorFontSize, MIN_FONT, MAX_FONT)) s.editorFontSize = patch.editorFontSize
    if (inRange(patch.maxTransfers, 1, 10)) s.maxTransfers = patch.maxTransfers
    if (inRange(patch.termScrollback, MIN_SCROLLBACK, MAX_SCROLLBACK)) s.termScrollback = patch.termScrollback
    // the Mac App Store edition writes its logs in its container
    if (isFolderPath(patch.termLogDir) && !this.isMas) s.termLogDir = patch.termLogDir.trim()
    this.applyLaunch(patch)
  }

  /** What happens when a server opens: the terminal, an action at connection, an action in each new terminal. */
  private applyLaunch(patch: SettingsPatch): void {
    const s = this.value
    for (const key of ['startAction', 'termAction'] as const)
      if (isActionRef(patch[key]) && patch[key] !== 'none') s[key] = patch[key]
    if (patch.serverLaunch && typeof patch.serverLaunch === 'object')
      s.serverLaunch = mergeServerLaunch(s.serverLaunch || {}, patch.serverLaunch)
  }

  private applyBooleans(patch: SettingsPatch): void {
    const keys = [
      'editorWrap',
      'editorMinimap',
      'restoreConnections',
      'showLocalPane',
      'autoTerminal',
      'termRightClickPaste',
      'termLog',
      'notifyLongTasks',
    ] as const
    for (const key of keys) if (typeof patch[key] === 'boolean') this.value[key] = patch[key]
    if (typeof patch.autoDownload === 'boolean' && !this.isMas) this.value.autoDownload = patch.autoDownload
  }
}

// Settings, the session restored at launch, and the external applications offered by "Edit with…".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { nativeTheme, shell } from 'electron'
import { LIGHT_THEMES, type SessionTab, type SettingsPatch } from '@shared/settings/types'
import type { AppContext } from '../../core/app-context'
import * as configPath from '../../core/config-path'
import { handle, listen } from '../../core/ipc'
import * as sessionState from '../../core/session-state'

export interface SettingsHooks {
  /** the configuration folder changed: everything is read again from the new one */
  configRootChanged(): void
  /** a setting another service follows changed (auto-download, parallel transfers) */
  applied(): void
}

/** Light themes give light native controls; the others dark ones. */
export function applyNativeTheme(theme: string): void {
  if (theme === 'system') nativeTheme.themeSource = 'system'
  else nativeTheme.themeSource = LIGHT_THEMES.includes(theme) ? 'light' : 'dark'
}

function changeConfigPath(ctx: AppContext, patch: SettingsPatch, previousRoot: string, hooks: SettingsHooks): void {
  const settings = ctx.settings.current
  const nextPath = typeof patch.configPath === 'string' ? patch.configPath.trim() : ''
  if (nextPath === settings.configPath) return
  if (nextPath) {
    const target = path.resolve(nextPath)
    fs.mkdirSync(target, { recursive: true })
    if (!configPath.hasCyberdogConfig(target) && patch.copyConfigOnChange)
      configPath.copyCyberdogConfig(previousRoot, target)
    settings.configPath = target
  } else settings.configPath = ''
  hooks.configRootChanged()
}

function registerSettings(ctx: AppContext, hooks: SettingsHooks): void {
  const { settings, platform } = ctx
  handle('settings:get', () => settings.current)
  handle('settings:set', patch => {
    const previousRoot = settings.configRoot
    settings.applyPatch(patch)
    if (patch.restoreConnections === false) forgetSession(ctx)
    if (!platform.isMas && 'configPath' in patch) changeConfigPath(ctx, patch, previousRoot, hooks)
    hooks.applied()
    settings.save()
    applyNativeTheme(settings.current.theme)
    return settings.current
  })
  handle('settings:config-status', dir => {
    const target = path.resolve(String(dir || '').trim())
    return { path: target, hasConfig: configPath.hasCyberdogConfig(target) }
  })
  handle('settings:pick-config', async () => {
    const r = await ctx.window.showOpenDialog({
      defaultPath: settings.current.configPath || ctx.app.getPath('userData'),
      properties: ['openDirectory', 'createDirectory'],
    })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
}

const sessionFile = (ctx: AppContext) => path.join(ctx.app.getPath('userData'), 'session.json')

function forgetSession(ctx: AppContext): void {
  try {
    fs.unlinkSync(sessionFile(ctx))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

/** The tabs to open again at launch: only servers that still exist, and only from the same configuration. */
function registerSession(ctx: AppContext): void {
  const { settings, config } = ctx
  handle('session:get', () => {
    if (!settings.current.restoreConnections) return []
    try {
      const saved = JSON.parse(fs.readFileSync(sessionFile(ctx), 'utf8')) as { configRoot: string; tabs: unknown }
      if (saved.configRoot !== settings.configRoot) return []
      return sessionState.normalizeSession(saved.tabs, config.servers) as SessionTab[]
    } catch {
      return []
    }
  })
  listen('session:update', (_event, items) => {
    if (!settings.current.restoreConnections) return
    try {
      const tabs = sessionState.normalizeSession(items, config.servers)
      fs.writeFileSync(sessionFile(ctx), JSON.stringify({ configRoot: settings.configRoot, tabs }), { mode: 0o600 })
    } catch (error) {
      console.warn('Cannot save session:', (error as Error).message)
    }
  })
}

// "Edit with…": macOS application names for `open -a`, Windows executables
const MAC_APPS = ['Visual Studio Code', 'Cursor', 'Zed', 'Sublime Text', 'Nova', 'BBEdit', 'TextEdit']
const env = (key: string) => process.env[key] || ''

function windowsApps(): Array<[string, string[]]> {
  return [
    [
      'Visual Studio Code',
      [
        path.join(env('LOCALAPPDATA'), 'Programs/Microsoft VS Code/Code.exe'),
        path.join(env('ProgramFiles'), 'Microsoft VS Code/Code.exe'),
      ],
    ],
    ['Cursor', [path.join(env('LOCALAPPDATA'), 'Programs/cursor/Cursor.exe')]],
    [
      'Notepad++',
      [
        path.join(env('ProgramFiles'), 'Notepad++/notepad++.exe'),
        path.join(env('ProgramFiles(x86)'), 'Notepad++/notepad++.exe'),
      ],
    ],
    ['Sublime Text', [path.join(env('ProgramFiles'), 'Sublime Text/sublime_text.exe')]],
    ['Notepad', [path.join(env('SystemRoot'), 'System32/notepad.exe')]],
  ]
}

function installedApps(isWin: boolean) {
  if (!isWin) {
    const dirs = ['/Applications', '/System/Applications', path.join(os.homedir(), 'Applications')]
    return MAC_APPS.filter(app => dirs.some(dir => fs.existsSync(`${dir}/${app}.app`))).map(app => ({
      label: app,
      target: app,
    }))
  }
  return windowsApps()
    .map(([label, paths]) => ({ label, target: paths.find(p => fs.existsSync(p)) ?? '' }))
    .filter(app => app.target)
}

function registerApplication(ctx: AppContext): void {
  const { app, platform, t } = ctx
  handle('app:version', () => app.getVersion())
  handle('app:downloads', () => app.getPath('downloads'))
  handle('apps:list', () => installedApps(platform.isWin))
  handle('apps:pick', async () => {
    const r = await ctx.window.showOpenDialog(
      platform.isWin
        ? {
            defaultPath: env('ProgramFiles'),
            properties: ['openFile'],
            filters: [{ name: 'Applications', extensions: ['exe'] }],
          }
        : {
            defaultPath: '/Applications',
            properties: ['openFile'],
            filters: [{ name: 'Applications', extensions: ['app'] }],
          },
    )
    return r.filePaths[0]
  })
  // cyberdog:url in an action's output: web links only
  handle('link:open', url => {
    let parsed: URL
    try {
      parsed = new URL(String(url))
    } catch {
      throw new Error(t('qa.bad_url'))
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(t('qa.bad_url'))
    return shell.openExternal(parsed.href)
  })
  // "Show in Finder / Explorer" for a downloaded file
  handle('files:reveal', file => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !fs.existsSync(file)) throw new Error(t('dl.missing'))
    shell.showItemInFolder(file)
  })
}

export function registerSettingsFeatures(ctx: AppContext, hooks: SettingsHooks): void {
  registerSettings(ctx, hooks)
  registerSession(ctx)
  registerApplication(ctx)
}

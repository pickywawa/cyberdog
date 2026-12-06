// The application window: menu, size and position kept between launches, protections of the page.
import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow, dialog, Menu, nativeTheme, screen, type BrowserWindowConstructorOptions } from 'electron'
import type { AppContext } from './app-context'
import * as paths from './paths'
import * as windowState from './window-state'

interface SavedState {
  bounds?: Electron.Rectangle
  maximized?: boolean
}

const SAVE_DELAY = 250
const MIN_WIDTH = 1040
const MIN_HEIGHT = 560

/** macOS: the application menu (settings, shortcuts); elsewhere the window has no menu bar. */
export function installMenu(ctx: AppContext): void {
  const { platform, t, window } = ctx
  if (!platform.isMac) return Menu.setApplicationMenu(null)
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Cyberdog',
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { label: t('settings.title') + '…', accelerator: 'Cmd+,', click: () => window.send('app:open-settings') },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [{ label: t('kb.title'), accelerator: 'Cmd+/', click: () => window.send('app:shortcuts') }],
      },
    ]),
  )
}

class WindowStateFile {
  private timer: NodeJS.Timeout | undefined

  constructor(private readonly file: string) {}

  read(): SavedState | undefined {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as SavedState
    } catch {
      return undefined
    }
  }

  /** Saves the normal bounds a moment after the last move or resize, and when the window closes. */
  follow(win: BrowserWindow): void {
    const schedule = () => {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.save(win), SAVE_DELAY)
    }
    for (const event of ['resize', 'move', 'maximize', 'unmaximize'] as const) win.on(event as 'resize', schedule)
    win.on('close', () => {
      clearTimeout(this.timer)
      this.save(win)
    })
  }

  private save(win: BrowserWindow): void {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
    try {
      fs.writeFileSync(this.file, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }))
    } catch (error) {
      console.warn('Cannot save window state:', (error as Error).message)
    }
  }
}

function windowOptions(ctx: AppContext, saved: SavedState | undefined): BrowserWindowConstructorOptions {
  const { app, platform } = ctx
  const primary = screen.getPrimaryDisplay()
  const displays = [primary, ...screen.getAllDisplays().filter(d => d.id !== primary.id)]
  const bounds = windowState.restoreWindow(saved, displays) as Electron.Rectangle
  let frame: BrowserWindowConstructorOptions = app.isPackaged ? {} : { icon: paths.devIcon() }
  if (platform.isMac) frame = { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } }
  return {
    ...bounds,
    minWidth: Math.min(MIN_WIDTH, bounds.width),
    minHeight: Math.min(MIN_HEIGHT, bounds.height),
    ...frame,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16171d' : '#ffffff',
    webPreferences: {
      preload: paths.preloadScript(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: platform.isMas ? ['--cyberdog-mas'] : [],
    },
  }
}

/** The page stays the application's: no new windows, no navigation, and a question before losing unsaved edits. */
function protect(ctx: AppContext, win: BrowserWindow): void {
  const { t } = ctx
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  // files with unsaved changes in the editor: the page asks (beforeunload), here the user decides
  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: [t('editor.quit_anyway'), t('btn.cancel')],
      defaultId: 1,
      cancelId: 1,
      message: t('editor.unsaved_quit'),
    })
    if (choice === 0) event.preventDefault()
  })
}

export function createMainWindow(ctx: AppContext, onLoaded: () => void): BrowserWindow {
  const state = new WindowStateFile(path.join(ctx.app.getPath('userData'), 'window-state.json'))
  const saved = state.read()
  const win = new BrowserWindow(windowOptions(ctx, saved))
  ctx.window.attach(win)
  protect(ctx, win)
  win.once('ready-to-show', () => {
    if (saved?.maximized) win.maximize()
    win.show()
  })
  state.follow(win)
  win.webContents.once('did-finish-load', onLoaded)
  void win.loadURL(paths.rendererUrl())
  return win
}

// Cyberdog's main process: the application's lifecycle. The services and features are assembled in app.ts.
import { app } from 'electron'
import { createContext, registerFeatures } from './app'
import * as configPath from './core/config-path'
import { createMainWindow, installMenu } from './core/main-window'
import * as paths from './core/paths'

app.setName('Cyberdog')
// the data location stays the same whatever the application bundle and its version
configPath.initializeUserData(app)

const ctx = createContext({
  isMac: process.platform === 'darwin',
  isWin: process.platform === 'win32',
  // process.mas: the sandboxed build, with no access outside its container except files the user picks
  isMas: !!process.mas,
})
const features = registerFeatures(ctx)

if (!app.requestSingleInstanceLock()) app.quit()
else app.on('second-instance', (_event, argv) => features.receiveInvite(argv))

void app.whenReady().then(() => {
  features.onReady()
  if (!app.isPackaged) app.dock?.setIcon(paths.devIcon())
  installMenu(ctx)
  createMainWindow(ctx, () => features.onWindowLoaded())
})

app.on('will-quit', () => features.onQuit())
app.on('window-all-closed', () => app.quit())

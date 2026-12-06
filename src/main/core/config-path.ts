// The configuration folder: the application data folder by default, or one the user chose (a synced folder), into
// which the current configuration may be copied.
import fs from 'node:fs'
import path from 'node:path'

const CONFIG_DIRS = ['servers', 'actions']
const CONFIG_FILES = ['groups.json', 'paths.json', 'paths.json.bak', 'log-favorites.json']

const holdsJson = (dir: string): boolean =>
  fs.existsSync(dir) && fs.readdirSync(dir).some(file => file.endsWith('.json'))

/** the folder already holds a Cyberdog configuration */
export function hasCyberdogConfig(dir: string | null | undefined): boolean {
  if (!dir || !fs.existsSync(dir)) return false
  if (CONFIG_FILES.some(name => fs.existsSync(path.join(dir, name)))) return true
  return CONFIG_DIRS.some(name => holdsJson(path.join(dir, name)))
}

/** copies the configuration files and folders; the other files of the target stay */
export function copyCyberdogConfig(sourceDir: string, targetDir: string): void {
  fs.mkdirSync(targetDir, { recursive: true })
  for (const name of [...CONFIG_DIRS, ...CONFIG_FILES]) {
    const source = path.join(sourceDir, name)
    if (!fs.existsSync(source)) continue
    const target = path.join(targetDir, name)
    if (fs.statSync(source).isDirectory()) fs.cpSync(source, target, { recursive: true, force: true })
    else fs.copyFileSync(source, target)
  }
}

interface PathsApp {
  getPath(name: 'appData'): string
  setPath(name: 'userData', dir: string): void
}

/** userData is <appData>/Cyberdog in every edition and channel; Electron wants the folder to exist */
export function initializeUserData(app: PathsApp): string {
  const dir = path.join(app.getPath('appData'), 'Cyberdog')
  fs.mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
  return dir
}

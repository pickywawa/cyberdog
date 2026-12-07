// Updates without electron-updater's own logic: whether this copy can replace itself, which release asset to download,
// and how to open the downloaded package.
import path from 'node:path'

export interface InstallSupport {
  install: boolean
  onQuit: boolean
}

const NO_INSTALL: InstallSupport = Object.freeze({ install: false, onQuit: false })
const SELF_INSTALL: InstallSupport = Object.freeze({ install: true, onQuit: true })

export interface InstallEnvironment {
  platform: string
  env?: Record<string, string | undefined>
  execPath: string
  resourcesPath: string
  readFile(file: string): Promise<unknown>
  canWrite(dir: string): Promise<boolean>
  signingTeam(bundle: string): Promise<string>
}

/** Linux: the AppImage replaces itself; the .deb goes through dpkg/apt and asks for an administrator password, so it
 * waits for an explicit click instead of prompting at quit */
async function linuxSupport({ env = {}, resourcesPath, readFile }: InstallEnvironment): Promise<InstallSupport> {
  if (env.APPIMAGE) return SELF_INSTALL
  const type = await readFile(path.posix.join(resourcesPath, 'package-type')).then(
    text => String(text).trim(),
    () => '',
  )
  return type === 'deb' ? { install: true, onQuit: false } : NO_INSTALL
}

/** macOS: Squirrel.Mac only accepts an update signed by the same team, so ad hoc builds, translocated copies and
 * read-only locations (a mounted DMG, an Applications folder the user cannot write to) stay manual */
async function macSupport({ execPath, canWrite, signingTeam }: InstallEnvironment): Promise<InstallSupport> {
  const bundle = path.posix.resolve(execPath, '../../..')
  if (!bundle.endsWith('.app') || bundle.includes('/AppTranslocation/')) return NO_INSTALL
  if (!(await canWrite(path.posix.dirname(bundle))) || !(await canWrite(bundle))) return NO_INSTALL
  return (await signingTeam(bundle)) ? SELF_INSTALL : NO_INSTALL
}

/** Whether this copy can replace itself through electron-updater (`install`), and whether a downloaded update may be
 * installed silently when Cyberdog quits (`onQuit`). Everything else falls back to the release package or page.
 * Windows: the NSIS installer edition (not the portable exe). */
export async function detectInstallSupport(environment: InstallEnvironment): Promise<InstallSupport> {
  const { platform, env = {} } = environment
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_DIR ? NO_INSTALL : SELF_INSTALL
  if (platform === 'linux') return linuxSupport(environment)
  if (platform === 'darwin') return macSupport(environment)
  return NO_INSTALL
}

/** `codesign -dv` output (stderr) → the signing team, '' for ad hoc or unsigned builds */
export function parseSigningTeam(output: unknown): string {
  const match = /^TeamIdentifier=(.+)$/m.exec(String(output || ''))
  const team = match?.[1]?.trim() ?? ''
  return /^[A-Z0-9]{10}$/.test(team) ? team : ''
}

const versionOf = (value: unknown): number[] | null => {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(value))
  return match ? match.slice(1).map(Number) : null
}

export function isNewerVersion(latest: unknown, current: unknown): boolean {
  const a = versionOf(latest)
  const b = versionOf(current)
  if (!a || !b) return false
  const i = a.findIndex((n, k) => n !== b[k])
  return i >= 0 && (a[i] as number) > (b[i] as number)
}

export interface ReleaseAsset {
  name: string
  browser_download_url: string
  digest?: string
}

export interface UpdateAsset {
  name: string
  url: string
  /** sha256, '' when the release gives none */
  digest: string
}

const RELEASE_URL = /^https:\/\/github\.com\/pickywawa\/cyberdog\/releases\/download\//
const ASSET_NAMES: Record<string, (version: string, arch: string) => string> = {
  darwin: (version, arch) => `Cyberdog-${version}-mac-${arch}.dmg`,
  win32: version => `Cyberdog-${version}-portable-x64.exe`,
}

/** the package of the release for this computer; none on Linux (updated by hand from the release page) */
export function selectUpdateAsset(
  release: { assets?: unknown },
  platform: string,
  arch: string,
  version: string,
): UpdateAsset | undefined {
  const name = ASSET_NAMES[platform]?.(version, arch)
  if (!name || !Array.isArray(release.assets)) return undefined
  const asset = (release.assets as ReleaseAsset[]).find(item => item.name === name)
  if (!asset || !RELEASE_URL.test(asset.browser_download_url)) return undefined
  const digest = String(asset.digest || '')
  return { name, url: asset.browser_download_url, digest: digest.startsWith('sha256:') ? digest.slice(7) : '' }
}

export interface OpenPackage {
  platform: string
  file: string
  version: string
  dialog: { showMessageBox(window: unknown, options: object): Promise<{ response: number }> }
  shell: { openPath(file: string): Promise<string> }
  app: { quit(): void }
  window: unknown
  t(key: string, values?: Record<string, unknown>): string
}

/** opens the downloaded package; a DMG must open before the running app quits (after the user agreed) */
export async function openUpdatePackage({ platform, file, version, dialog, shell, app, window, t }: OpenPackage) {
  const quitAfterOpen = platform === 'darwin' && /\.dmg$/i.test(file)
  if (quitAfterOpen) {
    const { response } = await dialog.showMessageBox(window, {
      ...{ type: 'question', title: t('update.mac_title'), message: t('update.mac_message', { version }) },
      ...{ detail: t('update.mac_detail'), buttons: [t('update.mac_install'), t('update.mac_later')] },
      ...{ defaultId: 0, cancelId: 1, noLink: true },
    })
    if (response !== 0) return
  }
  const error = await shell.openPath(file)
  if (error) throw new Error(error)
  if (quitAfterOpen) app.quit()
}

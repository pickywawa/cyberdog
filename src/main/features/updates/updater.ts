// Self-update for the GitHub editions. electron-updater installs the update itself where the platform allows it
// (Windows installer, signed macOS app, AppImage, .deb: see detectInstallSupport); the Windows portable exe, unsigned
// macOS builds and the other Linux packages download the release package (or open the release page) instead.
// The Mac App Store edition ships build/mas/stubs/updater.ts instead: updates come from the App Store.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import type { App, Dialog, Net, Shell } from 'electron'
import electronUpdater, { type AppUpdater } from 'electron-updater'
import type { UpdateState } from '@shared/settings/types'
import { handle } from '../../core/ipc'
import { downloadAsset } from './update-download'
import {
  detectInstallSupport,
  isNewerVersion,
  openUpdatePackage,
  parseSigningTeam,
  selectUpdateAsset,
  type InstallSupport,
  type UpdateAsset,
} from './update-version'

const LATEST_RELEASE = 'https://api.github.com/repos/pickywawa/cyberdog/releases/latest'
const RELEASES_PAGE = 'https://github.com/pickywawa/cyberdog/releases/latest'
const NO_PACKAGE = 'The release does not contain a compatible update package.'

export interface UpdaterDeps {
  app: App
  net: Net
  shell: Shell
  dialog: Dialog
  send(channel: 'app:update', state: UpdateState): void
  t(key: string, values?: Record<string, unknown>): string
  getWindow(): unknown
  getSettings(): { autoDownload?: boolean }
}

export interface Updater {
  setAutoDownload(value: boolean): void
  check(): Promise<void>
}

interface Release {
  tag_name: string
  name?: string
  body?: string
  html_url?: string
  assets?: unknown
}

/** The AppImage and the .deb are packed from the same directory, so an AppImage may carry the .deb "package-type"
 * marker that makes electron-updater pick its DebUpdater: the APPIMAGE variable is the reliable signal. */
function platformUpdater(): AppUpdater {
  return process.platform === 'linux' && process.env.APPIMAGE
    ? new electronUpdater.AppImageUpdater()
    : electronUpdater.autoUpdater
}

const signingTeam = (bundle: string): Promise<string> =>
  new Promise(resolve => {
    execFile('/usr/bin/codesign', ['-dv', '--verbose=2', bundle], { timeout: 10000 }, (error, _out, stderr) =>
      resolve(error ? '' : parseSigningTeam(stderr)),
    )
  })

const canWrite = (file: string): Promise<boolean> =>
  fs.promises.access(file, fs.constants.W_OK).then(
    () => true,
    () => false,
  )

/** what is known of the newer release */
interface Offer {
  version?: string
  name: string
  notes: string
  url?: string
  asset?: UpdateAsset
  /** the package downloaded by hand */
  file?: string
}

class SelfUpdater implements Updater {
  private readonly auto = platformUpdater()
  private offer: Offer = { name: '', notes: '' }
  /** install: electron-updater replaces the app; manual: the release package is downloaded and opened */
  private mode: 'install' | 'manual' = 'manual'
  private ready = false
  private downloading = false
  private installAfterDownload = false
  private percent = 0
  private lastState = 'current'
  private checking?: Promise<unknown>
  private opening: Promise<void> | null = null
  private support: InstallSupport = { install: false, onQuit: false }
  private supportCheck?: Promise<InstallSupport>

  constructor(private readonly d: UpdaterDeps) {
    this.auto.autoDownload = false
    this.auto.autoInstallOnAppQuit = false
    this.listen()
    handle('app:update:status', async () => {
      await this.installSupport()
      return this.status(this.lastState)
    })
    handle('app:update:action', () => this.act(true))
    handle('app:update:download', () => this.act(false))
  }

  /** On a platform that installs by itself, this setting is "install updates automatically": download in the
   * background, then replace the application when Cyberdog quits. */
  setAutoDownload(value: boolean): void {
    this.auto.autoDownload = !!value
    this.auto.autoInstallOnAppQuit = !!value && this.mode === 'install' && this.support.onQuit
    if (this.lastState === 'ready') this.send('ready')
  }

  async check(): Promise<void> {
    if (!this.d.app.isPackaged) return
    try {
      const response = await this.d.net.fetch(LATEST_RELEASE, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Cyberdog' },
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
      const release = (await response.json()) as Release
      if (isNewerVersion(release.tag_name, this.d.app.getVersion())) await this.offerRelease(release)
      else this.forget()
    } catch (error) {
      console.error('Unable to check for Cyberdog updates:', error)
      this.send('error')
    }
  }

  // ---- state ----

  private status(state: string, extra: Partial<UpdateState> = {}): UpdateState {
    const { version, name, notes, url } = this.offer
    return {
      ...{ state, mode: this.mode, version, name, notes, url, percent: this.percent },
      // the downloaded update replaces the application on its own when Cyberdog quits
      installOnQuit: this.mode === 'install' && this.auto.autoInstallOnAppQuit,
      // the settings then offer "install updates automatically" rather than "download"
      canAutoInstall: this.support.onQuit,
      ...extra,
    }
  }

  private send(state: string, extra?: Partial<UpdateState>): void {
    this.lastState = state
    this.d.send('app:update', this.status(state, extra))
  }

  private installSupport(): Promise<InstallSupport> {
    if (!this.d.app.isPackaged) return Promise.resolve(this.support)
    this.supportCheck ||= detectInstallSupport({
      ...{ platform: process.platform, env: process.env, execPath: process.execPath },
      ...{ resourcesPath: process.resourcesPath, readFile: file => fs.promises.readFile(file, 'utf8') },
      ...{ canWrite, signingTeam },
    })
      .catch((error: unknown) => {
        console.error('Unable to detect how Cyberdog can update itself:', error)
        return { install: false, onQuit: false }
      })
      .then(support => (this.support = support))
    return this.supportCheck
  }

  /** the release is not newer: nothing to offer */
  private forget(): void {
    this.offer = { name: '', notes: '' }
    Object.assign(this, { ready: false, downloading: false, percent: 0 })
    this.send('current')
  }

  private useManual(error?: unknown): void {
    if (error) console.error('Cyberdog update failed; opening the release page instead:', error)
    Object.assign(this, { mode: 'manual', downloading: false, installAfterDownload: false })
    this.send('available')
  }

  // ---- checking ----

  private async offerRelease(release: Release): Promise<void> {
    const version = String(release.tag_name).replace(/^v/, '')
    const url = /^https:\/\/github\.com\/pickywawa\/cyberdog\/releases\//.test(release.html_url ?? '')
      ? release.html_url
      : RELEASES_PAGE
    this.offer = {
      ...{ version, url, name: String(release.name || release.tag_name) },
      ...{
        notes: String(release.body || '')
          .trim()
          .slice(0, 12000),
      },
    }
    const support = await this.installSupport()
    this.mode = support.install ? 'install' : 'manual'
    this.auto.autoInstallOnAppQuit = support.onQuit && !!this.d.getSettings().autoDownload
    this.offer.asset = selectUpdateAsset(release, process.platform, process.arch, version)
    if (this.mode === 'install' && !(await this.installable())) return
    if (!this.d.getSettings().autoDownload) return this.send(this.downloading ? 'downloading' : 'available')
    if (this.mode === 'manual')
      this.download(false).catch(error => console.error('Unable to download Cyberdog update:', error))
  }

  /** electron-updater finds the update; otherwise the release package is offered */
  private async installable(): Promise<boolean> {
    try {
      this.checking = this.auto.checkForUpdates()
      const result = (await this.checking) as { isUpdateAvailable?: boolean } | null
      if (result?.isUpdateAvailable) return true
      this.useManual(new Error(NO_PACKAGE))
    } catch (error) {
      this.useManual(error)
    }
    return false
  }

  // ---- installing ----

  private async act(install: boolean): Promise<void> {
    const { url, version } = this.offer
    if (!url || !version) throw new Error('No Cyberdog update is available.')
    this.installAfterDownload = install
    if (this.mode !== 'install') return this.actManually(install)
    try {
      await this.checking
    } catch (error) {
      this.useManual(error)
      return this.d.shell.openExternal(url)
    }
    if (this.mode !== 'install') return this.d.shell.openExternal(url)
    // silent install, then Cyberdog starts again on the new version
    if (this.ready) return install ? this.auto.quitAndInstall(true, true) : undefined
    if (!this.downloading) await this.downloadUpdate(url)
  }

  private async actManually(install: boolean): Promise<void> {
    if (this.ready && this.offer.file) return install ? this.openDownloaded() : undefined
    if (!this.downloading) await this.download()
  }

  private async downloadUpdate(url: string): Promise<void> {
    this.downloading = true
    this.send('downloading', { percent: 0 })
    try {
      await this.auto.downloadUpdate()
    } catch (error) {
      this.useManual(error)
      await this.d.shell.openExternal(url)
    }
  }

  /** downloads the release package into Downloads (opening the release page when there is none) */
  private async download(openFallback = true): Promise<void> {
    const { asset, url } = this.offer
    if (!asset) {
      if (openFallback && url) return this.d.shell.openExternal(url)
      throw new Error(NO_PACKAGE)
    }
    Object.assign(this, { downloading: true, percent: 0 })
    this.send('downloading')
    try {
      this.offer.file = await downloadAsset(this.d.net, asset, this.d.app.getPath('downloads'), percent => {
        this.percent = percent
        this.send('downloading')
      })
    } catch (error) {
      Object.assign(this, { downloading: false, percent: 0 })
      this.useManual(error)
      throw error
    }
    Object.assign(this, { ready: true, downloading: false, percent: 100 })
    this.send('ready')
    if (this.installAfterDownload) await this.openDownloaded()
  }

  private openDownloaded(): Promise<void> {
    this.installAfterDownload = false
    if (this.opening) return this.opening
    const { dialog, shell, app, t } = this.d
    this.opening = openUpdatePackage({
      ...{ platform: process.platform, file: this.offer.file ?? '', version: this.offer.version ?? '' },
      ...{ dialog, shell, app, window: this.d.getWindow(), t },
    }).finally(() => (this.opening = null))
    return this.opening
  }

  // ---- electron-updater ----

  private listen(): void {
    const auto = this.auto
    auto.on('update-available', info => {
      this.offer.version = info.version
      if (this.d.getSettings().autoDownload && this.mode === 'install') this.downloading = true
      this.send(this.downloading ? 'downloading' : 'available')
    })
    auto.on('download-progress', progress => {
      Object.assign(this, { downloading: true, percent: Math.floor(progress.percent) })
      this.send('downloading')
    })
    auto.on('update-downloaded', info => {
      Object.assign(this, { ready: true, downloading: false, percent: 100 })
      this.send('ready', { version: info.version })
      if (this.installAfterDownload) auto.quitAndInstall(true, true)
    })
    // A failed download, or an update the platform refuses to stage (Squirrel.Mac signature check, missing package):
    // the release package is offered instead so the user is never stuck on an update that never installs.
    auto.on('error', error => {
      if (this.mode !== 'install' || !this.offer.version) return
      this.ready = false
      auto.autoInstallOnAppQuit = false
      this.useManual(error)
    })
    auto.on('update-not-available', () => {
      if (this.mode === 'install' && this.offer.version) this.useManual(new Error(NO_PACKAGE))
    })
  }
}

export function createUpdater(deps: UpdaterDeps): Updater {
  return new SelfUpdater(deps)
}

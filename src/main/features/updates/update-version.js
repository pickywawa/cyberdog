const path = require('path')

const NO_INSTALL = Object.freeze({ install: false, onQuit: false })

// Whether this copy can replace itself through electron-updater (`install`), and whether a downloaded update may be
// installed silently when Cyberdog quits (`onQuit`). Everything else falls back to the release package or page.
// - Windows: the NSIS installer edition (not the portable exe).
// - Linux: the AppImage replaces itself; the .deb goes through dpkg/apt and asks for an administrator password,
//   so it waits for an explicit click instead of prompting at quit.
// - macOS: Squirrel.Mac only accepts an update signed by the same team, so ad hoc builds, translocated copies
//   and read-only locations (a mounted DMG, an Applications folder the user cannot write to) stay manual.
async function detectInstallSupport({ platform, env = {}, execPath, resourcesPath, readFile, canWrite, signingTeam }) {
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_DIR ? NO_INSTALL : { install: true, onQuit: true }
  if (platform === 'linux') {
    if (env.APPIMAGE) return { install: true, onQuit: true }
    let type = ''
    try { type = String(await readFile(path.posix.join(resourcesPath, 'package-type'))).trim() } catch {}
    return type === 'deb' ? { install: true, onQuit: false } : NO_INSTALL
  }
  if (platform === 'darwin') {
    const bundle = path.posix.resolve(execPath, '../../..')
    if (!bundle.endsWith('.app') || bundle.includes('/AppTranslocation/')) return NO_INSTALL
    if (!await canWrite(path.posix.dirname(bundle)) || !await canWrite(bundle)) return NO_INSTALL
    return await signingTeam(bundle) ? { install: true, onQuit: true } : NO_INSTALL
  }
  return NO_INSTALL
}

// `codesign -dv` output (stderr) → the signing team, '' for ad hoc or unsigned builds.
function parseSigningTeam(output) {
  const match = /^TeamIdentifier=(.+)$/m.exec(String(output || ''))
  const team = match ? match[1].trim() : ''
  return /^[A-Z0-9]{10}$/.test(team) ? team : ''
}

function isNewerVersion(latest, current) {
  const parse = value => {
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(value))
    return match ? match.slice(1).map(Number) : null
  }
  const a = parse(latest)
  const b = parse(current)
  if (!a || !b) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

function selectUpdateAsset(release, platform, arch, version) {
  const name = platform === 'darwin' ? `Cyberdog-${version}-mac-${arch}.dmg`
    : platform === 'win32' ? `Cyberdog-${version}-portable-x64.exe`
    : ''
  if (!name) return undefined // Linux : mise à jour manuelle depuis la page de release
  const asset = Array.isArray(release.assets) && release.assets.find(item => item.name === name)
  if (!asset || !/^https:\/\/github\.com\/pickywawa\/cyberdog\/releases\/download\//.test(asset.browser_download_url)) return undefined
  return {
    name,
    url: asset.browser_download_url,
    digest: String(asset.digest || '').startsWith('sha256:') ? String(asset.digest).slice(7) : '',
  }
}

// The DMG must be opened successfully before quitting the running application.
async function openUpdatePackage({ platform, file, version, dialog, shell, app, window, t }) {
  const quitAfterOpen = platform === 'darwin' && /\.dmg$/i.test(file)
  if (quitAfterOpen) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      title: t('update.mac_title'),
      message: t('update.mac_message', { version }),
      detail: t('update.mac_detail'),
      buttons: [t('update.mac_install'), t('update.mac_later')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    })
    if (response !== 0) return
  }
  const error = await shell.openPath(file)
  if (error) throw new Error(error)
  if (quitAfterOpen) app.quit()
}

module.exports = { isNewerVersion, selectUpdateAsset, openUpdatePackage, detectInstallSupport, parseSigningTeam }

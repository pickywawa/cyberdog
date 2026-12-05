// Mac App Store edition (build/electron-builder.mas.js): runs after packaging, before signing.
// Electron's Info.plist declares camera, microphone, audio capture and Bluetooth access, and allows any HTTP load
// (App Transport Security). Cyberdog uses none of these: App Review must not see capabilities without a feature.
// Its connections go through Chromium and Node networking, which App Transport Security does not cover.
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const REMOVED_KEYS = [
  'NSCameraUsageDescription',
  'NSMicrophoneUsageDescription',
  'NSAudioCaptureUsageDescription',
  'NSBluetoothAlwaysUsageDescription',
  'NSBluetoothPeripheralUsageDescription',
  'NSAppTransportSecurity',
]

function infoPlists(dir) {
  const found = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) found.push(...infoPlists(full))
    else if (entry.name === 'Info.plist') found.push(full)
  }
  return found
}

exports.default = async ctx => {
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`)
  for (const plist of infoPlists(app)) {
    const keys = execFileSync('plutil', ['-convert', 'json', '-o', '-', plist]).toString()
    for (const key of REMOVED_KEYS) if (keys.includes(`"${key}"`)) execFileSync('plutil', ['-remove', key, plist])
  }
}

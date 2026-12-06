// Mac App Store build configuration (npm run dist:mas), derived from package.json → build.
// electron-builder does not combine the top-level `files` with `mas.files` the way one would expect: as soon as the
// platform adds patterns, the whole project (backend, docs, site, tests…) is packaged. This edition therefore declares
// its complete file list here. The bundles in out/ are those of the Mac App Store edition (CYBERDOG_EDITION=mas,
// see build/mas/edition.js), already checked by build/mas-check.js; the modules they no longer require stay out too.
const base = require('../package.json').build

module.exports = {
  ...base,
  publish: null,
  // no camera / microphone / Bluetooth declarations, no App Transport Security exception
  afterPack: 'build/mas-afterPack.js',
  // team invitation links (cyberdog://): no account in this edition
  protocols: [],
  files: [
    'out/**/*',
    'resources/**/*',
    'package.json',
    '!resources/*.ps1',
    '!**/node_modules/node-pty/**',
    '!**/node_modules/electron-updater/**',
    ...base.mas.files,
  ],
  asarUnpack: [],
  mas: { ...base.mas, files: undefined },
}

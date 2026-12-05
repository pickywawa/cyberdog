// Mac App Store build configuration (npm run dist:mas), derived from package.json → build.
// electron-builder does not combine the top-level `files` with `mas.files` the way one would expect: as soon as the
// platform adds patterns, the whole project (backend, docs, site, tests…) is packaged. This edition therefore declares
// its complete file list here, and swaps in build/mas/stubs and build/mas/generated (see build/mas/removed.js and
// build/mas-prepare.js) for the features that the App Sandbox does not allow.
const base = require('../package.json').build

const fs = require('fs')
const path = require('path')

// Generated copies (build/mas-prepare.js) replace their source file.
const generatedDir = path.join(__dirname, 'mas', 'generated')
const generated = dir => fs.readdirSync(path.join(generatedDir, dir), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? generated(path.join(dir, e.name)) : [path.join(dir, e.name)])
const removed = [...require('./mas/removed'), ...generated('src')]

module.exports = {
  ...base,
  publish: null,
  // no camera / microphone / Bluetooth declarations, no App Transport Security exception
  afterPack: 'build/mas-afterPack.js',
  // team invitation links (cyberdog://): no account in this edition
  protocols: [],
  files: [
    {
      filter: [
        ...base.files,
        ...base.mas.files,
        ...removed.map(pattern => '!' + pattern),
      ],
    },
    { from: 'build/mas/stubs', to: '.', filter: ['**/*'] },
    { from: 'build/mas/generated', to: '.', filter: ['**/*'] },
  ],
  mas: { ...base.mas, files: undefined },
}

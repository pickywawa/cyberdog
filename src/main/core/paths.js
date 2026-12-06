// Where the application's files are, once bundled: the main process runs from out/main/index.js, both from the
// sources and inside the packaged app.asar, so the application root is two folders up.
const path = require('node:path')

const appRoot = path.join(__dirname, '..', '..')

/** A file the application ships next to its code (resources/). */
const resource = name => path.join(appRoot, 'resources', name)

/** The same file outside the archive: external programs (PowerShell) cannot read inside app.asar. */
const unpackedResource = name => resource(name).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')

module.exports = {
  appRoot,
  resource,
  unpackedResource,
  preloadScript: () => path.join(appRoot, 'out', 'preload', 'index.js'),
  rendererIndex: () => path.join(appRoot, 'src', 'legacy-renderer', 'index.html'),
  nodeModule: (...parts) => path.join(appRoot, 'node_modules', ...parts),
  devIcon: () => path.join(appRoot, 'build', 'icon.png'),
}

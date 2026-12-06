// Where the application's files are, once bundled: the main process runs from out/main/index.js, both from the
// sources and inside the packaged app.asar, so the application root is two folders up.
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const appRoot = path.join(__dirname, '..', '..')

/** A file the application ships next to its code (resources/). */
const resource = name => path.join(appRoot, 'resources', name)

/** The same file outside the archive: external programs (PowerShell) cannot read inside app.asar. */
const unpackedResource = name => resource(name).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')

/** The Vue interface (src/renderer, built into out/renderer) instead of the legacy one, while it is being written. */
const vueInterface = () => process.env.CYBERDOG_UI === 'vue'

const rendererIndex = () =>
  vueInterface()
    ? path.join(appRoot, 'out', 'renderer', 'index.html')
    : path.join(appRoot, 'src', 'legacy-renderer', 'index.html')

/** The page of the window: electron-vite's dev server under `npm run dev`, otherwise the built page. */
const rendererUrl = () =>
  vueInterface() && process.env.ELECTRON_RENDERER_URL
    ? process.env.ELECTRON_RENDERER_URL
    : pathToFileURL(rendererIndex()).href

module.exports = {
  appRoot,
  resource,
  unpackedResource,
  preloadScript: () => path.join(appRoot, 'out', 'preload', 'index.js'),
  rendererIndex,
  rendererUrl,
  nodeModule: (...parts) => path.join(appRoot, 'node_modules', ...parts),
  devIcon: () => path.join(appRoot, 'build', 'icon.png'),
}

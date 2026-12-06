// Where the application's files are, once bundled: the main process runs from out/main/index.js, both from the
// sources and inside the packaged app.asar, so the application root is two folders up.
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const appRoot = path.join(__dirname, '..', '..')

/** a file the application ships next to its code (resources/) */
export const resource = (name: string): string => path.join(appRoot, 'resources', name)

/** the same file outside the archive: external programs (PowerShell) cannot read inside app.asar */
export const unpackedResource = (name: string): string =>
  resource(name).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')

export const preloadScript = (): string => path.join(appRoot, 'out', 'preload', 'index.js')

/** the interface (src/renderer), built into out/renderer */
export const rendererIndex = (): string => path.join(appRoot, 'out', 'renderer', 'index.html')

/** the page of the window: electron-vite's dev server under `npm run dev`, otherwise the built page */
export const rendererUrl = (): string => process.env.ELECTRON_RENDERER_URL || pathToFileURL(rendererIndex()).href

export const devIcon = (): string => path.join(appRoot, 'build', 'icon.png')

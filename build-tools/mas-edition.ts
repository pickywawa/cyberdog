// The Mac App Store edition (CYBERDOG_EDITION=mas): the bundles leave out what the App Sandbox does not allow
// (build/mas/edition.js). The modules of those features are replaced by their stubs, the marked source blocks are
// dropped, their texts are pruned from the translation catalog, and __MAS__ is true so that the interface leaves
// their registration out. build/mas-check.js then checks the bundles.
import fs from 'node:fs'
import { relative, resolve } from 'node:path'
import type { Plugin } from 'vite'
import edition from '../build/mas/edition.js'

export const isMasEdition = process.env.CYBERDOG_EDITION === 'mas'

const root = resolve(__dirname, '..')
const stubs = resolve(root, 'build/mas/stubs')

const fileOf = (id: string): string => (id.split('?')[0] ?? '').replace(/\\/g, '/')
const sourcePath = (file: string): string => relative(root, file).replace(/\\/g, '/')

const isCatalog = (file: string): boolean =>
  file.startsWith(`${resolve(root, 'src/shared/i18n/locales')}/`.replace(/\\/g, '/')) && file.endsWith('.json')

export function masEdition(): Plugin {
  return {
    name: 'cyberdog-mas-edition',
    enforce: 'pre',
    load(id) {
      const file = fileOf(id)
      const stub = (edition.STUBS as Record<string, string>)[sourcePath(file)]
      if (stub) return fs.readFileSync(resolve(stubs, stub), 'utf8')
      // an asset imported is written to the package even when the code using it is left out
      if ((edition.REMOVED_ASSETS as string[]).some(dir => sourcePath(file).startsWith(dir))) return 'export default ""'
      return null
    },
    transform(code, id) {
      const file = fileOf(id)
      if (!file.startsWith(`${root}/src/`.replace(/\\/g, '/'))) return null
      let text = isCatalog(file) ? edition.pruneCatalog(code, sourcePath(file)) : code
      if (/<mas-(omit|only)>/.test(text)) text = edition.stripMarkers(text, sourcePath(file))
      return text === code ? null : { code: text, map: null }
    },
  }
}

/** the plugins and constants of the edition being built, for each bundle; the Mac App Store bundles are minified
 * (no comment of the sources is left in them) */
export const editionOptions = () => ({
  define: { __MAS__: JSON.stringify(isMasEdition) },
  plugins: isMasEdition ? [masEdition()] : [],
  minify: isMasEdition,
})

// The modules of src/shared/ are still written for both require() (main process) and <script> (legacy interface).
// For the Vue interface, this plugin serves them as ES modules: module.exports becomes the default export and
// relative require() calls become imports. It goes away once those modules are converted to TypeScript.
import type { Plugin } from 'vite'

const RELATIVE_REQUIRE = /require\((['"])(\.{1,2}\/[^'"]+)\1\)/g

const withExtension = (spec: string) => (/\.(js|json)$/.test(spec) ? spec : spec + '.js')

export function sharedCommonJs(sharedDir: string): Plugin {
  const root = sharedDir.replace(/\\/g, '/')
  return {
    name: 'cyberdog-shared-commonjs',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0]?.replace(/\\/g, '/') ?? ''
      if (!file.startsWith(root) || !file.endsWith('.js')) return null
      const imports: string[] = []
      const body = code.replace(RELATIVE_REQUIRE, (_match, _quote, spec: string) => {
        const name = `__shared${imports.length}`
        imports.push(`import ${name} from ${JSON.stringify(withExtension(spec))}`)
        return name
      })
      const prelude = 'const module = { exports: {} };\nconst exports = module.exports;\n'
      return { code: `${imports.join('\n')}\n${prelude}${body}\nexport default module.exports\n`, map: null }
    },
  }
}

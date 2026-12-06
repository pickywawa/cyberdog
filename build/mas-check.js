// Checks the bundles of the Mac App Store edition (CYBERDOG_EDITION=mas electron-vite build) before they are
// packaged: no forbidden word nor marker, no text of a removed feature left in the catalog, no module of a removed
// feature, no vault logo. Fails with the list of what is left.
const fs = require('node:fs')
const path = require('node:path')
const { FORBIDDEN, FORBIDDEN_MODULES, isRemovedKey } = require('./mas/edition')

const out = path.join(__dirname, '..', 'out')
const walk = dir =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })

if (!fs.existsSync(out)) throw new Error('mas-check: build the Mac App Store edition first (npm run build:mas)')

const offenders = []
const CATALOG_ENTRY = /["']([a-z][\w-]*(?:\.[\w-]+)+)["']\s*:/g
for (const full of walk(out)) {
  const file = path.relative(out, full)
  if (/\.(ico)$/.test(file) || /vaults?[\\/]/.test(file)) offenders.push(`${file}: a vault logo`)
  if (!/\.(js|mjs|cjs|html|css|json)$/.test(file)) continue
  const text = fs.readFileSync(full, 'utf8')
  text.split('\n').forEach((line, index) => {
    const word = FORBIDDEN.exec(line)
    if (word) offenders.push(`${file}:${index + 1} "${word[0]}"`)
    for (const [, key] of line.matchAll(CATALOG_ENTRY)) if (isRemovedKey(key)) offenders.push(`${file}: text ${key}`)
  })
  for (const name of FORBIDDEN_MODULES) if (text.includes(name)) offenders.push(`${file}: ${name}`)
}

if (offenders.length) {
  const shown = [...new Set(offenders)]
  throw new Error(`mas-check: the package would still contain (${shown.length}):\n  ` + shown.slice(0, 80).join('\n  '))
}
console.log('mas-check: the bundles hold no feature of the GitHub edition')

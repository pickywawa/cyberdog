// Quick actions exported and imported one per JSON file in a ZIP (adm-zip: the same on macOS and Windows).
import fs from 'node:fs'
import path from 'node:path'
import AdmZip from 'adm-zip'

type Item = Record<string, unknown>

/** only the listed fields are written (never a password or a host key) */
export async function exportZip(items: Item[], file: string, fields = ['name', 'host', 'port', 'user', 'key']) {
  const routed = items.some(item => (item.networkAccess as { mode?: string } | undefined)?.mode === 'bastion')
  if (routed) throw new Error('Routed servers require a configuration ZIP with dependencies')
  const zip = new AdmZip()
  items.forEach((item, i) => {
    const name = `${String(i + 1).padStart(2, '0')}-${String(item.name).replace(/[^\w.-]+/g, '_')}.json`
    zip.addFile(name, Buffer.from(JSON.stringify(Object.fromEntries(fields.map(key => [key, item[key]])), null, 2)))
  })
  fs.writeFileSync(file, zip.toBuffer())
}

const isItemFile = (entry: AdmZip.IZipEntry): boolean => {
  const name = entry.entryName
  const finderFile = name.includes('__MACOSX') || path.basename(name).startsWith('._')
  return name.endsWith('.json') && !finderFile && entry.header.size <= 1e5
}

/** the JSON objects in the order of their names (a ZIP made by the Finder or the Explorer works too), read in memory:
 * nothing is extracted to the disk */
export async function readZip(file: string): Promise<unknown[]> {
  const entries = new AdmZip(file)
    .getEntries()
    .filter(entry => !entry.isDirectory)
    .sort((a, b) => a.entryName.localeCompare(b.entryName))
  const items: unknown[] = []
  for (const entry of entries.filter(isItemFile)) {
    try {
      items.push(JSON.parse(entry.getData().toString('utf8')))
    } catch {
      // not JSON: left out
    }
  }
  return items
}

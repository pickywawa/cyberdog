// The configuration ZIP: a manifest, then one JSON file per group, server, action and saved path. Only the listed
// fields are written (never a secret); reading is done in memory, nothing is extracted to the disk.
import fs from 'node:fs'
import AdmZip from 'adm-zip'

export const TYPES = ['groups', 'servers', 'actions', 'paths'] as const
export type ConfigKind = (typeof TYPES)[number]

/** an item as written or read: read from a ZIP, it is not checked yet */
export type Item = Record<string, unknown>
export type Bundle = Record<ConfigKind, Item[]>
/** the configuration as the application holds it (typed servers, groups…): read here as loose items */
export type Lists = { readonly [K in ConfigKind]: readonly object[] }

export const asBundle = (lists: Lists): Bundle => lists as unknown as Bundle

/** the fields that identify a server across installations */
export const REF = ['host', 'port', 'user', 'type', 'bucket']

const FIELDS: Record<ConfigKind, string[]> = {
  groups: ['id', 'name', 'favorite', 'collapsed'],
  servers: [
    ...['id', 'name', 'host', 'port', 'user', 'key', 'group', 'favorite', 'website', 'tags', 'downloadDir'],
    ...['authMode', 'type', 'url', 'region', 'bucket', 'preset', 'virtualHost', 'security', 'insecureTls'],
    ...['profile', 'azureAuth', 'tenant', 'clientId'],
  ],
  actions: ['id', 'name', 'script', 'serverId', 'server'],
  paths: ['id', 'name', 'path', 'serverId', 'server'],
}
const MAX_SIZE = 32 * 1024 * 1024
const MAX_ITEM = 1024 * 1024

/** the fields of an object that are set */
export const pick = (value: Item, fields: string[]): Item =>
  Object.fromEntries(fields.filter(key => value[key] !== undefined).map(key => [key, value[key]]))

export const emptyBundle = (): Bundle => ({ groups: [], servers: [], actions: [], paths: [] })

export interface WriteOptions {
  version?: number
  /** the features the bundle needs to be read (ssh-bastion) */
  features?: string[]
  /** what an edition adds to an item (the route of a server) */
  transformItem?: (kind: ConfigKind, item: Item, raw: Item) => Item
}

export interface ReadOptions {
  versions?: number[]
  features?: string[]
}

const isRouted = (server: Item): boolean => {
  const access = server.networkAccess as { mode?: string } | undefined
  return !!access && access.mode !== 'direct'
}

function manifest(data: Bundle, options: WriteOptions): Buffer {
  const counts = Object.fromEntries(TYPES.map(kind => [kind, data[kind].length]))
  const features = options.features?.length ? { features: options.features } : {}
  const content = { format: 'cyberdog-config', version: options.version || 1, ...features }
  return Buffer.from(JSON.stringify({ ...content, created: new Date().toISOString(), counts }, null, 2))
}

/** the item as written: its fields, and the identity of its server for an action or a path */
function written(kind: ConfigKind, value: Item, options: WriteOptions): Item {
  let item = pick(value, FIELDS[kind])
  if (options.transformItem) item = options.transformItem(kind, item, value)
  if ((kind === 'paths' || kind === 'actions') && item.server) item.server = pick(item.server as Item, REF)
  return item
}

export function writeBundle(lists: Lists, file: string, options: WriteOptions = {}): void {
  const data = asBundle(lists)
  if (!options.transformItem && data.servers.some(isRouted))
    throw new Error('Unsupported connection configuration; use an edition that preserves its metadata')
  const zip = new AdmZip()
  zip.addFile('manifest.json', manifest(data, options))
  for (const kind of TYPES)
    for (const [i, value] of data[kind].entries()) {
      const name = String(value.name || 'item')
        .replace(/[^\w.-]+/g, '_')
        .slice(0, 80)
      const entry = `${kind}/${String(i + 1).padStart(3, '0')}-${name}.json`
      zip.addFile(entry, Buffer.from(JSON.stringify(written(kind, value, options), null, 2)))
    }
  fs.writeFileSync(file, zip.toBuffer())
}

/** the files of the ZIP, without the folders and the Finder's own files (__MACOSX, ._name) */
function entriesOf(file: string): AdmZip.IZipEntry[] {
  if (fs.statSync(file).size > MAX_SIZE) throw new Error('Configuration ZIP exceeds 32 MB')
  const entries = new AdmZip(file).getEntries().filter(entry => {
    const name = entry.entryName
    return !entry.isDirectory && !name.includes('__MACOSX') && !(name.split('/').at(-1) ?? '').startsWith('._')
  })
  const total = entries.reduce((sum, entry) => sum + entry.header.size, 0)
  if (entries.length > 10000 || total > MAX_SIZE) throw new Error('Configuration ZIP exceeds size limits')
  return entries
}

function checkManifest(entry: AdmZip.IZipEntry, options: ReadOptions): void {
  if (entry.header.size > 10000) throw new Error('Invalid configuration manifest')
  const found = JSON.parse(entry.getData().toString('utf8')) as {
    format?: unknown
    version?: unknown
    features?: unknown
  }
  const known = (feature: unknown) => (options.features ?? []).includes(feature as string)
  const features = found.features
  const supported =
    found.format === 'cyberdog-config' &&
    (options.versions ?? [1]).includes(found.version as number) &&
    (!features || (Array.isArray(features) && features.every(known)))
  if (!supported) throw new Error('Unsupported configuration ZIP version')
}

/** an item of a ZIP without manifest: a server or an action exported one by one by older versions */
function addLegacy(data: Bundle, value: Item | null): void {
  if (value?.host) data.servers.push(value)
  else if (value?.script) data.actions.push(value)
}

export function readBundle(file: string, options: ReadOptions = {}): Bundle {
  const entries = entriesOf(file)
  const manifestEntry = entries.find(entry => entry.entryName === 'manifest.json')
  if (manifestEntry) checkManifest(manifestEntry, options)
  const data = emptyBundle()
  for (const entry of entries) {
    if (!entry.entryName.endsWith('.json') || entry === manifestEntry) continue
    if (entry.header.size > MAX_ITEM) throw new Error('Configuration item exceeds 1 MB')
    const kind = entry.entryName.match(/^(groups|servers|actions|paths)\/[^/]+\.json$/)?.[1] as ConfigKind | undefined
    if (manifestEntry && !kind) continue
    const value = JSON.parse(entry.getData().toString('utf8')) as Item
    if (kind) data[kind].push(value)
    else addLegacy(data, value)
  }
  return data
}

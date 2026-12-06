// Transmit 5: one metadata plist per favorite (com_panic_transmit_* keys), or the NSKeyedArchiver plist of
// Connections.transmitstore. Passwords stay in the keychain.
import { checkSize, httpsUrl, joinGroup, type Draft, type Entry } from './common'
import { elementsOf, parseXml, type XmlElement as Element } from './xml'

type Dict = Record<string, unknown>
type Plist = string | number | boolean | Buffer | Plist[] | { [key: string]: Plist } | null

/** the value of the first key matching */
const field = (dict: Dict, pattern: RegExp): unknown => {
  const key = Object.keys(dict).find(found => pattern.test(found))
  return key === undefined ? undefined : dict[key]
}

/** the type and connection fields of a favorite's protocol; null for one Cyberdog does not open */
function typeOf(protocol: string, host: string, port: number | undefined): Draft | null {
  if (/sftp|ssh/.test(protocol)) return { type: 'ssh', port: port || 22 }
  if (/ftp/.test(protocol)) {
    let security = /ftps|ssl|tls/.test(protocol) ? 'explicit' : 'none'
    if (/implicit/.test(protocol)) security = 'implicit'
    return { type: 'ftp', security, port: port || (security === 'implicit' ? 990 : 21) }
  }
  if (/s3/.test(protocol)) return { type: 's3', url: httpsUrl(host, port) }
  if (/dav/.test(protocol))
    return { type: 'webdav', url: httpsUrl(host, port, /https|ssl|tls/.test(protocol) || port === 443) }
  return null
}

function favoriteOf(dict: Dict): Entry | null {
  const host = field(dict, /server$|hostname$|address$/i)
  if (typeof host !== 'string' || !host) return null
  const port = Number(field(dict, /port$/i)) || undefined
  const typed = typeOf(String(field(dict, /protocol$/i) || 'sftp').toLowerCase(), host, port)
  if (!typed) return null
  const name = String(field(dict, /nickname$/i) || field(dict, /^(name|title)$/i) || host)
  const user = String(field(dict, /username$|user$/i) || '')
  const group = typeof dict.group === 'string' ? dict.group : undefined
  return { ...typed, name, group, host, user, pw: 'external' }
}

export function transmit(dicts: unknown[]): Entry[] {
  return dicts.map(dict => favoriteOf((dict ?? {}) as Dict)).filter(entry => entry !== null)
}

const elements = elementsOf

function dictOf(node: Element): Plist {
  const dict: { [key: string]: Plist } = {}
  const children = elements(node)
  for (let i = 0; i + 1 < children.length; i += 2)
    dict[(children[i] as Element).textContent ?? ''] = plistValue(children[i + 1] as Element)
  return dict
}

const SCALARS: Record<string, (text: string) => Plist> = {
  string: text => text,
  date: text => text,
  integer: Number,
  real: Number,
  true: () => true,
  false: () => false,
  data: text => Buffer.from(text.replace(/\s+/g, ''), 'base64'),
}

function plistValue(node: Element): Plist {
  if (node.nodeName === 'dict') return dictOf(node)
  if (node.nodeName === 'array') return elements(node).map(plistValue)
  const read = Object.hasOwn(SCALARS, node.nodeName) ? SCALARS[node.nodeName] : undefined
  return read ? read(node.textContent ?? '') : null
}

/** an XML plist as plain values (dict, array, string, number, boolean, Buffer) */
export function plistXml(xml: string): Plist {
  checkSize(xml)
  if (/<!ENTITY/i.test(xml)) throw new Error('Invalid plist')
  const doc = parseXml(xml)
  const root = doc.documentElement && elements(doc.documentElement)[0]
  return root ? plistValue(root) : null
}

const isUid = (value: unknown): value is { CF$UID: number } =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && 'CF$UID' in value

/** the objects of an NSKeyedArchiver plist, their references resolved (cycles included) */
class Unarchiver {
  private readonly seen = new Map<unknown, unknown>()

  constructor(private readonly objects: unknown[]) {}

  resolve(found: unknown): unknown {
    const value = isUid(found) ? this.objects[found.CF$UID] : found
    if (value === '$null') return null
    if (!value || typeof value !== 'object' || Buffer.isBuffer(value)) return value
    if (this.seen.has(value)) return this.seen.get(value)
    const dict = value as Dict
    if (Array.isArray(value)) return this.list(value, value)
    if (Array.isArray(dict['NS.objects']) && !dict['NS.keys']) return this.list(value, dict['NS.objects'])
    return this.dict(dict)
  }

  private list(source: object, items: unknown[]): unknown[] {
    const list: unknown[] = []
    this.seen.set(source, list)
    for (const item of items) list.push(this.resolve(item))
    return list
  }

  private dict(source: Dict): Dict {
    const dict: Dict = {}
    this.seen.set(source, dict)
    const keys = source['NS.keys']
    if (Array.isArray(keys)) {
      const values = source['NS.objects'] as unknown[]
      keys.forEach((key, i) => (dict[String(this.resolve(key))] = this.resolve(values[i])))
    } else for (const [key, value] of Object.entries(source)) if (key !== '$class') dict[key] = this.resolve(value)
    return dict
  }
}

/** an NSKeyedArchiver plist as plain values; anything else as it is */
export function unarchive(archive: unknown): unknown {
  const { $objects: objects, $top: top } = (archive ?? {}) as { $objects?: unknown; $top?: Dict }
  if (!Array.isArray(objects)) return archive
  return new Unarchiver(objects).resolve(top?.root ?? Object.values(top ?? {})[0])
}

const isGroup = (node: Dict): boolean =>
  Array.isArray(node.connections) || Array.isArray(node.children) || Array.isArray(node.groups)

const isFavorite = (dict: Dict): boolean => {
  const hostKey = Object.keys(dict).find(key => /^(server|address|host|hostname)$/i.test(key))
  return !!hostKey && typeof dict[hostKey] === 'string'
}

/** the name of a group, as a step of the group path; none for the site group and the history */
const groupName = (dict: Dict): string[] =>
  isGroup(dict) && typeof dict.name === 'string' && !/^(GlobalSiteGroup|History)/i.test(dict.name) ? [dict.name] : []

/** Transmit groups { name, connections, groups | children } -> the favorites, tagged with their group path */
export function transmitStore(root: unknown): Entry[] {
  const favorites: Dict[] = []
  const seen = new Set<unknown>()
  const visit = (node: unknown, trail: string[]): void => {
    if (!node || typeof node !== 'object' || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) return node.forEach(child => visit(child, trail))
    const dict = node as Dict
    if (isFavorite(dict)) return void favorites.push({ ...dict, group: joinGroup(trail) })
    const path = [...trail, ...groupName(dict)]
    for (const [key, value] of Object.entries(dict)) if (!/^history/i.test(key) && key !== 'parent') visit(value, path)
  }
  visit(root, [])
  return transmit(favorites)
}

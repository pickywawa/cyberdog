// Enterprise vault adapters (TeamPass, Keeper, ManageEngine PMP, Devolutions Server, Remote Desktop Manager).
// Read-only secret access; no automatic approval or checkout.
import { ENTERPRISE_PROVIDERS, type Connector, type Provider, type ProviderDeps, type VaultItem } from './vault-types'
import { fail, targetFromURL, type Values } from './vault-values'

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ITEMS = 1000
const KEEPER_UID = /^[A-Za-z0-9_-]{20,80}$/
const DIGITS = /^\d+$/

/** an enterprise vault's base URL: https, no credential, query or fragment */
export function baseURL(value: unknown): string {
  let url: URL
  try {
    url = new URL(String(value))
  } catch {
    return fail('url_error')
  }
  // eslint-disable-next-line no-control-regex -- control characters are what is refused
  const unsafe = url.username || url.password || url.search || url.hash || /[\x00-\x1f]/.test(String(value))
  if (url.protocol !== 'https:' || unsafe) fail('url_error')
  return url.href.replace(/\/+$/, '')
}

const CHECKS: Record<string, (input: Values, c: Connector, platform: NodeJS.Platform) => void> = {
  teampass(input, c) {
    c.folderIds = String(input.folderIds || '').trim()
    if (!/^\d+(?:,\d+){0,49}$/.test(c.folderIds)) fail('invalid')
  },
  devolutions(_input, c) {
    const badKey = !c.applicationKey || c.applicationKey.length > 512
    if (badKey || !GUID.test(c.remoteVaultId || '')) fail('invalid')
  },
  rdm(_input, c, platform) {
    if (platform !== 'win32') fail('windows_only')
    if (!GUID.test(c.dataSourceId || '') || !GUID.test(c.remoteVaultId || '')) fail('invalid')
  },
}

/** checks a connector being saved (and keeps its URL and folders) */
export function validate(input: Values, c: Connector, platform: NodeJS.Platform): void {
  if (['teampass', 'manageengine', 'devolutions'].includes(c.provider)) c.url = baseURL(input.url)
  CHECKS[c.provider]?.(input, c, platform)
}

function list(value: unknown): Values[] {
  if (!Array.isArray(value)) return fail('response')
  if (value.length > MAX_ITEMS) fail('limit')
  return value as Values[]
}

function object(value: unknown): Values {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('response')
  return value as Values
}

const name = (value: unknown, fallback: unknown): string => String(value || fallback).slice(0, 200)

interface KeeperField {
  label?: string
  type?: string
  value?: unknown
}

function keeperField(result: Values, field: KeeperField): void {
  const v = Array.isArray(field.value) ? (field.value[0] as unknown) : field.value
  if (field.label && typeof v === 'string') result[field.label] = v
  const o = v && typeof v === 'object' ? (v as Values) : null
  if (field.type === 'host' && o) {
    result.host = o.hostName
    result.port = o.port
  } else if (field.type === 'keyPair' && o) result.private_key = o.privateKey
  else if (typeof v === 'string' && field.type) result[field.type] = v
}

/** the values of a Keeper record: its fields by label and by type */
export function keeperFields(item: { fields?: KeeperField[]; custom?: KeeperField[] }): Values {
  const result: Values = Object.create(null) as Values
  for (const field of [...(item.fields || []), ...(item.custom || [])]) keeperField(result, field)
  return { ...targetFromURL(result.url), ...result, username: result.username || result.login }
}

/** a header carrying the connector's token */
function tokenHeaders(d: ProviderDeps, c: Connector, header: string): Record<string, string> {
  const token = d.credential(c)
  if (!token) fail('locked')
  if (/[\r\n]/.test(token)) fail('invalid')
  return { [header]: token }
}

const request = (d: ProviderDeps, c: Connector, route: string, options: RequestInit = {}): Promise<Values> =>
  d.httpJSON(c.url + route, options)

// ---- TeamPass ----
const bearer = (d: ProviderDeps, c: Connector): Record<string, string> => ({
  Authorization: 'Bearer ' + (tokenHeaders(d, c, 'Authorization').Authorization ?? ''),
})
const inFolders = (c: Connector, item: Values): boolean => (c.folderIds ?? '').split(',').includes(String(item.id_tree))

function teamPassPage(c: Connector, page: Values[], result: VaultItem[]): void {
  for (const item of page) {
    if (!DIGITS.test(String(item.id)) || !inFolders(c, item)) fail('response')
    if (!Number(item.inactif)) result.push({ id: String(item.id), name: name(item.label, item.id) })
  }
  if (result.length > MAX_ITEMS) fail('limit')
}

function teamPass(d: ProviderDeps): Provider {
  return {
    async browse(c) {
      const result: VaultItem[] = []
      const headers = bearer(d, c)
      for (let offset = 0; offset <= MAX_ITEMS; offset += 100) {
        const query = new URLSearchParams({ folders: c.folderIds ?? '', limit: '100', offset: String(offset) })
        const page = list(await request(d, c, '/api/v1/item/inFolders?' + query.toString(), { headers }))
        teamPassPage(c, page, result)
        if (page.length < 100) return result
      }
      return fail('limit')
    },
    async read(c, id) {
      if (!DIGITS.test(id)) fail('invalid')
      const items = list(await request(d, c, '/api/v1/item/get?id=' + id, { headers: bearer(d, c) }))
      const item = items.find(x => String(x.id) === id)
      if (!item || Number(item.inactif) || !inFolders(c, item)) return fail('denied')
      const fields: Values = Object.create(null) as Values
      for (const f of (item.fields as Values[] | undefined) || []) {
        const key = (f.title || f.label) as string | undefined
        if (key && typeof f.value === 'string') fields[key] = f.value
      }
      const values = { ...fields, ...targetFromURL(item.url), username: item.login, password: item.pwd }
      return d.normalize(values, c.mapping)
    },
  }
}

// ---- Keeper ----
function keeper(d: ProviderDeps): Provider {
  return {
    async browse(c) {
      const records = list(await d.command(c, ['secret', 'list', '--json']))
      return records.map(record => {
        if (!KEEPER_UID.test(String(record.uid || ''))) fail('response')
        return { id: String(record.uid), name: name(record.title, record.uid) }
      })
    },
    async read(c, id) {
      if (!KEEPER_UID.test(id)) fail('invalid')
      const data = await d.command(c, ['secret', 'get', '--json', '--force-array', '--uid', id])
      const item = list(data).find(record => record.uid === id)
      if (!item) return fail('missing')
      return d.normalize(keeperFields(item), c.mapping)
    },
  }
}

// ---- ManageEngine Password Manager Pro ----
async function pmp(d: ProviderDeps, c: Connector, route: string): Promise<unknown> {
  const headers = { ...tokenHeaders(d, c, 'AUTHTOKEN'), ...(c.orgName ? { orgName: c.orgName } : {}) }
  const raw = await request(d, c, '/restapi/json/v1' + route, { headers })
  const operation = object(raw.operation)
  const status = (operation.result || operation['result ']) as Values | undefined
  if (!status || String(status.status || '').toLowerCase() !== 'success') fail('denied')
  return operation.Details
}

const pmpAccounts = async (d: ProviderDeps, c: Connector, rid: string): Promise<Values> =>
  object(await pmp(d, c, '/resources/' + rid + '/accounts'))

async function pmpResource(d: ProviderDeps, c: Connector, resource: Values, result: VaultItem[]): Promise<void> {
  const rid = String(resource['RESOURCE ID'])
  if (!DIGITS.test(rid)) fail('response')
  const details = await pmpAccounts(d, c, rid)
  for (const account of list(details['ACCOUNT LIST'])) {
    const aid = String(account['ACCOUNT ID'])
    if (!DIGITS.test(aid)) fail('response')
    const label = String(resource['RESOURCE NAME'] || rid) + ' · ' + String(account['ACCOUNT NAME'] || aid)
    result.push({ id: rid + ':' + aid, name: label })
  }
  if (result.length > MAX_ITEMS) fail('limit')
}

function manageEngine(d: ProviderDeps): Provider {
  return {
    async browse(c) {
      const resources = list(await pmp(d, c, '/resources'))
      const result: VaultItem[] = []
      if (resources.length > 100) fail('limit')
      for (const resource of resources) await pmpResource(d, c, resource, result)
      return result
    },
    async read(c, id) {
      if (!/^\d+:\d+$/.test(id)) fail('invalid')
      const [rid = '', aid] = id.split(':')
      const details = await pmpAccounts(d, c, rid)
      const account = list(details['ACCOUNT LIST']).find(a => String(a['ACCOUNT ID']) === aid)
      if (!account) return fail('denied')
      const value = object(await pmp(d, c, '/resources/' + rid + '/accounts/' + aid + '/password'))
      const values = { host: details['DNS NAME'], username: account['ACCOUNT NAME'], password: value.PASSWORD }
      return d.normalize(values, c.mapping)
    },
  }
}

// ---- Devolutions Server ----
type Get = (route: string) => Promise<Values>

/** a signed-in session for one operation; its token is never kept */
async function devolutionsSession<T>(d: ProviderDeps, c: Connector, operation: (get: Get) => Promise<T>): Promise<T> {
  const body = JSON.stringify({ appKey: c.applicationKey, appSecret: d.credential(c) || fail('locked') })
  const login = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }
  const auth = object(await request(d, c, '/api/v1/login', login))
  if (typeof auth.tokenId !== 'string' || !auth.tokenId || /[\r\n]/.test(auth.tokenId)) fail('denied')
  const headers = { tokenId: auth.tokenId as string }
  try {
    return await operation(route => request(d, c, route, { headers }))
  } finally {
    // Do not replace the original access error. The token is never retained.
    await request(d, c, '/api/v1/logout', { method: 'POST', headers }).catch(() => {})
  }
}

const unwrap = (value: Values): unknown =>
  Array.isArray(value) ? value : (value?.data ?? value?.items ?? value?.entries ?? value)

function devolutionsPage(records: Values[], result: VaultItem[]): void {
  for (const entry of records) {
    const id = (entry.id || entry.ID) as string | undefined
    if (!GUID.test(id || '')) fail('response')
    result.push({ id: id as string, name: name(entry.name || entry.Name, id) })
  }
  if (result.length > MAX_ITEMS) fail('limit')
}

function devolutionsValues(entry: Values): Values {
  const values = (entry.credential || entry.credentials || entry) as Values
  const username = values.username || values.userName || entry.username
  return { ...values, host: values.host || entry.host, username, password: values.password }
}

function devolutions(d: ProviderDeps): Provider {
  return {
    browse: c =>
      devolutionsSession(d, c, async get => {
        const result: VaultItem[] = []
        for (let page = 0; page <= 10; page++) {
          const route = `/api/v1/vault/${c.remoteVaultId}/entry?pageSize=100&pageNumber=${page}`
          const records = list(unwrap(await get(route)))
          devolutionsPage(records, result)
          if (records.length < 100) return result
        }
        return fail('limit')
      }),
    async read(c, id) {
      if (!GUID.test(id)) fail('invalid')
      return devolutionsSession(d, c, async get => {
        const entry = object(unwrap(await get(`/api/v1/vault/${c.remoteVaultId}/entry/${id}`)))
        const own = entry.id || entry.ID
        if (own && String(own).toLowerCase() !== id.toLowerCase()) fail('response')
        return d.normalize(devolutionsValues(entry), c.mapping)
      })
    },
  }
}

// ---- Remote Desktop Manager (Windows, through PowerShell) ----
function rdm(d: ProviderDeps): Provider {
  const windows = (): void => {
    if (d.platform !== 'win32') fail('windows_only')
  }
  return {
    async browse(c) {
      windows()
      return list(await d.command(c, ['list'])).map(item => {
        if (!GUID.test(String(item.id || ''))) fail('response')
        return { id: String(item.id), name: name(item.name, item.id) }
      })
    },
    async read(c, id) {
      windows()
      if (!GUID.test(id)) fail('invalid')
      const value = object(await d.command(c, ['get', id]))
      if (String(value.id || '').toLowerCase() !== id.toLowerCase()) fail('response')
      return d.normalize(value, c.mapping)
    },
  }
}

export interface EnterpriseAdapters {
  has(provider: string): boolean
  browse(c: Connector): Promise<VaultItem[]>
  read(c: Connector, id: string): Promise<ReturnType<ProviderDeps['normalize']>>
}

export function createEnterpriseAdapters(d: ProviderDeps): EnterpriseAdapters {
  const api: Record<string, Provider> = {
    teampass: teamPass(d),
    keeper: keeper(d),
    manageengine: manageEngine(d),
    devolutions: devolutions(d),
    rdm: rdm(d),
  }
  const of = (c: Connector): Provider => api[c.provider] ?? fail('invalid')
  return {
    has: provider => ENTERPRISE_PROVIDERS.includes(provider),
    browse: c => of(c).browse(c),
    read: (c, id) => of(c).read(c, id),
  }
}

// The vaults read directly: HashiCorp Vault (KV v2 over HTTPS), Azure Key Vault (HTTPS), AWS Secrets Manager (aws),
// 1Password (op) and Bitwarden (bw).
import { readJSON, statusError, vaultFetch, type VaultFetch } from './vault-http'
import type { Connector, Provider, VaultItem } from './vault-types'
import { endpoint, fail, fieldsOf, normalize, ref, secretObject, segments, text, type Values } from './vault-values'

export interface BuiltinDeps {
  fetch: VaultFetch
  /** the token of a connector; throws when it is locked */
  credential(c: Connector): string
  /** the tool's raw output */
  command(c: Connector, args: string[]): Promise<string>
  /** the tool's JSON output */
  json(c: Connector, args: string[]): Promise<Values>
}

const MAX_ITEMS = 1000
const MAX_PAGES = 100
const CLI_ID = /^[a-zA-Z0-9-]{8,80}$/
const AZURE_NAME = /^[a-zA-Z0-9-]{1,127}$/

const tooMany = (result: unknown[]): void => {
  if (result.length > MAX_ITEMS) fail('limit')
}

// ---- HashiCorp Vault ----
async function hashicorpRequest(d: BuiltinDeps, c: Connector, route: string): Promise<Values> {
  const token = d.credential(c)
  if (!token) fail('locked')
  if (/[\r\n]/.test(token + (c.namespace || ''))) fail('invalid')
  const headers = { 'X-Vault-Token': token, ...(c.namespace ? { 'X-Vault-Namespace': c.namespace } : {}) }
  const r = await vaultFetch(d.fetch, endpoint(c.url) + '/v1/' + route, { headers })
  if (r.status === 404 && route.includes('/metadata/')) return { data: { keys: [] } }
  if (!r.ok) statusError(r.status)
  return readJSON(r)
}

/** a key of a folder listing: a name, or a folder name ending with "/" */
const badKey = (key: unknown): boolean =>
  typeof key !== 'string' || (key.includes('/') && !key.endsWith('/')) || key.slice(0, -1).includes('/')

async function hashicorpFolder(
  d: BuiltinDeps,
  c: Connector,
  prefix: string,
  found: { queue: string[]; result: VaultItem[] },
): Promise<void> {
  const route = `${segments(c.mount ?? '')}/metadata/${segments(prefix, true)}?list=true`
  const data = (await hashicorpRequest(d, c, route)).data as { keys?: unknown } | undefined
  if (!Array.isArray(data?.keys)) fail('response')
  for (const key of (data as { keys: unknown[] }).keys) {
    if (badKey(key)) fail('response')
    const k = key as string
    const folder = k.endsWith('/')
    const itemId = (prefix ? prefix + '/' : '') + (folder ? k.slice(0, -1) : k)
    segments(itemId)
    if (folder) found.queue.push(itemId)
    else found.result.push({ id: itemId, name: itemId })
  }
  if (found.queue.length + found.result.length > MAX_ITEMS) fail('limit')
}

function hashicorp(d: BuiltinDeps): Provider {
  return {
    async browse(c) {
      const found = { queue: [c.prefix || ''], result: [] as VaultItem[] }
      let count = 0
      while (found.queue.length) {
        if (++count > MAX_PAGES || found.result.length > MAX_ITEMS) fail('limit')
        await hashicorpFolder(d, c, found.queue.shift() ?? '', found)
      }
      return found.result
    },
    async read(c, itemId) {
      if (c.prefix && !itemId.startsWith(c.prefix + '/')) fail('invalid')
      const value = await hashicorpRequest(d, c, segments(c.mount ?? '') + '/data/' + segments(itemId))
      const data = (value.data as Values | undefined)?.data
      if (!data || typeof data !== 'object') fail('response')
      return normalize(data as Values, c.mapping)
    },
  }
}

// ---- Azure Key Vault ----
const azureOrigin = (c: Connector): string => `https://${c.azureVault}.vault.azure.net`

async function azureRequest(d: BuiltinDeps, c: Connector, url: string): Promise<Values> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return fail('response')
  }
  const outside = parsed.origin !== azureOrigin(c) || !/^\/secrets(?:\/|$)/.test(parsed.pathname)
  if (outside || parsed.username || parsed.password) fail('invalid')
  const token = d.credential(c)
  if (!token) fail('locked')
  const r = await vaultFetch(d.fetch, url, { headers: { Authorization: 'Bearer ' + token } })
  if (!r.ok) statusError(r.status)
  return readJSON(r)
}

/** the name of a secret listed by Azure (its id is its URL) */
function azureName(c: Connector, item: Values): string {
  let id: URL
  try {
    id = new URL(String(item.id))
  } catch {
    return fail('response')
  }
  if (id.origin !== azureOrigin(c)) fail('response')
  const name = id.pathname.split('/')[2]
  if (!AZURE_NAME.test(name || '')) fail('response')
  return name as string
}

function azure(d: BuiltinDeps): Provider {
  return {
    async browse(c) {
      const result: VaultItem[] = []
      let next: unknown = `${azureOrigin(c)}/secrets?api-version=7.4&maxresults=25`
      for (let steps = 1; next; steps++) {
        if (steps > MAX_PAGES) fail('limit')
        const page = await azureRequest(d, c, String(next))
        if (!Array.isArray(page.value)) fail('response')
        for (const item of page.value as Values[]) {
          const name = azureName(c, item)
          if ((item.attributes as Values | undefined)?.enabled !== false) result.push({ id: name, name })
        }
        tooMany(result)
        next = page.nextLink
      }
      return result
    },
    async read(c, itemId) {
      if (!AZURE_NAME.test(itemId)) fail('invalid')
      const item = await azureRequest(d, c, `${azureOrigin(c)}/secrets/${encodeURIComponent(itemId)}?api-version=7.4`)
      return normalize(secretObject(item.value), c.mapping)
    },
  }
}

// ---- AWS Secrets Manager ----
function awsPageArgs(c: Connector, next: unknown): string[] {
  const token = next ? ['--next-token', ref(next)] : []
  const filter = c.prefix ? ['--filters', JSON.stringify([{ Key: 'name', Values: [c.prefix] }])] : []
  return ['secretsmanager', 'list-secrets', '--no-paginate', '--max-results', '100', ...token, ...filter]
}

function aws(d: BuiltinDeps): Provider {
  return {
    async browse(c) {
      const result: VaultItem[] = []
      let next: unknown
      let steps = 0
      do {
        if (++steps > MAX_PAGES) fail('limit')
        const page = await d.json(c, awsPageArgs(c, next))
        if (!Array.isArray(page.SecretList)) fail('response')
        for (const item of page.SecretList as Values[]) {
          const name = item.Name
          if (typeof name === 'string' && (!c.prefix || name.startsWith(c.prefix))) result.push({ id: name, name })
        }
        tooMany(result)
        next = page.NextToken
      } while (next)
      return result
    },
    async read(c, itemId) {
      if (c.prefix && !itemId.startsWith(c.prefix)) fail('invalid')
      const args = ['secretsmanager', 'get-secret-value', '--secret-id', itemId, '--version-stage', 'AWSCURRENT']
      const item = await d.json(c, args)
      return normalize(secretObject(item.SecretString), c.mapping)
    },
  }
}

// ---- 1Password and Bitwarden ----
interface CliField {
  id?: string
  label?: string
  type?: string
}

/** an SSH key item of 1Password is read again in the OpenSSH format */
async function openSshKey(d: BuiltinDeps, c: Connector, itemId: string, item: Values): Promise<string> {
  const fields = (item.fields as CliField[] | undefined) || []
  const wanted = c.mapping?.privateKey
  const key = fields.find(f => f.id === (wanted || 'private_key') || f.label === wanted)
  const vaultId = (item.vault as { id?: string } | undefined)?.id
  if (!key?.id || !/^[a-zA-Z0-9_]{1,80}$/.test(key.id) || !/^[a-zA-Z0-9]{8,80}$/.test(vaultId || '')) fail('response')
  return d.command(c, ['read', `op://${vaultId}/${itemId}/${key?.id}?ssh-format=openssh`])
}

const isSshKey = (item: Values): boolean =>
  item.category === 'SSH_KEY' || ((item.fields as CliField[] | undefined) || []).some(f => f.type === 'SSHKEY')

function cliVault(d: BuiltinDeps): Provider {
  return {
    async browse(c) {
      const onePassword = ['item', 'list', '--format=json', ...(c.vault ? ['--vault', c.vault] : [])]
      const bitwarden = ['list', 'items', ...(c.search ? ['--search', c.search] : [])]
      if (c.provider === 'bitwarden') await d.command(c, ['sync'])
      const items: unknown = await d.json(c, c.provider === 'onepassword' ? onePassword : bitwarden)
      if (!Array.isArray(items) || items.length > 10000) return fail('limit')
      return (items as Values[])
        .filter(item => !item.deletedDate && CLI_ID.test(String(item.id || '')))
        .map(item => ({ id: String(item.id), name: text(item.title || item.name, 200) }))
    },
    async read(c, itemId) {
      if (!CLI_ID.test(itemId)) fail('invalid')
      const vault = c.vault ? ['--vault', c.vault] : []
      const onePassword = ['item', 'get', itemId, '--format=json', '--reveal', ...vault]
      if (c.provider === 'bitwarden') await d.command(c, ['sync'])
      const item = await d.json(c, c.provider === 'onepassword' ? onePassword : ['get', 'item', itemId])
      if (item.id !== itemId || item.deletedDate) fail('missing')
      const normalized = normalize(fieldsOf(item, c.provider), c.mapping)
      if (c.provider === 'onepassword' && normalized.privateKey && isSshKey(item))
        normalized.privateKey = await openSshKey(d, c, itemId, item)
      return normalized
    },
  }
}

export function builtinProviders(d: BuiltinDeps): Record<string, Provider> {
  const cli = cliVault(d)
  return { hashicorp: hashicorp(d), azure: azure(d), aws: aws(d), onepassword: cli, bitwarden: cli }
}

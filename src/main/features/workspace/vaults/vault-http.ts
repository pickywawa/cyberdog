// HTTPS calls to vault services: no redirect, no cookie, a timeout, and at most 2 MB of JSON read.
import { fail, type Values } from './vault-values'

const LIMIT = 2 * 1024 * 1024
const TIMEOUT = 30000

export interface VaultResponse {
  ok: boolean
  status: number
  headers?: { get(name: string): string | null }
  body?: { getReader?(): ReadableStreamDefaultReader<Uint8Array> } | null
  text(): Promise<string>
}
export type VaultFetch = (url: string, init: RequestInit) => Promise<VaultResponse>

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** the body as text, refused past the limit */
async function readBounded(r: VaultResponse): Promise<string> {
  const reader = r.body?.getReader?.()
  if (!reader) {
    const raw = await r.text()
    if (Buffer.byteLength(raw) > LIMIT) fail('limit')
    return raw
  }
  const decoder = new TextDecoder()
  let raw = ''
  let count = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      count += value.byteLength
      if (count > LIMIT) {
        await reader.cancel()
        fail('limit')
      }
      raw += decoder.decode(value, { stream: true })
    }
    return raw + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

/** the JSON of an answer; a vault's own error codes pass, anything else is an unreadable response */
export async function readJSON(r: VaultResponse): Promise<Values> {
  if (Number(r.headers?.get('content-length')) > LIMIT) fail('limit')
  try {
    return JSON.parse(await readBounded(r)) as Values
  } catch (e) {
    if (messageOf(e).startsWith('vault.')) throw e
    return fail('response')
  }
}

/** denied (401, 403), rate limited (429, when told apart) or unreachable */
export function statusError(status: number, rateLimited = false): never {
  if (status === 401 || status === 403) return fail('denied')
  return fail(rateLimited && status === 429 ? 'rate_limited' : 'network')
}

/** the call itself; a network failure says nothing more */
export async function vaultFetch(fetch: VaultFetch, url: string, init: RequestInit = {}): Promise<VaultResponse> {
  try {
    return await fetch(url, { ...init, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) })
  } catch {
    return fail('network')
  }
}

/** JSON from an https URL without credentials in it (enterprise vaults) */
export async function httpJSON(fetch: VaultFetch, url: string, options: RequestInit = {}): Promise<Values> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return fail('invalid')
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail('url_error')
  const response = await vaultFetch(fetch, url, options)
  if (!response.ok) statusError(response.status, true)
  return readJSON(response)
}

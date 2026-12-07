// The account's two services: Supabase Auth (sign-in, tokens) and the cyberdog-cloud gateway. The gateway derives the
// acting identity from the access token, never from anything the client claims about itself.
import { authError } from './cloud-errors'

export interface CloudConfig {
  supabaseUrl?: string
  supabaseAnonKey?: string
}

export interface FetchResponse {
  ok: boolean
  status: number
  json(): Promise<unknown>
}
export type FetchLike = (url: string, init: RequestInit) => Promise<FetchResponse>

export interface CloudHttp {
  config: CloudConfig
  fetch: FetchLike
}

/** what the authentication service answers (a session, or nothing worth reading) */
export interface AuthData {
  access_token?: unknown
  refresh_token?: unknown
  expires_in?: unknown
  user?: { id?: unknown; email?: unknown }
  session?: unknown
  [field: string]: unknown
}

const TIMEOUT = 30000

async function bodyOf(r: FetchResponse): Promise<Record<string, unknown>> {
  try {
    return ((await r.json()) ?? {}) as Record<string, unknown>
  } catch {
    return {}
  }
}

async function post(
  http: CloudHttp,
  url: string,
  init: { headers: Record<string, string>; body: unknown },
): Promise<FetchResponse> {
  try {
    return await http.fetch(url, {
      method: 'POST',
      headers: { apikey: http.config.supabaseAnonKey ?? '', 'Content-Type': 'application/json', ...init.headers },
      body: JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT),
    })
  } catch {
    throw new Error('network')
  }
}

/** a call to Supabase Auth; token: the session's, for the calls that need it */
export async function authCall(
  http: CloudHttp,
  endpoint: string,
  body: object = {},
  token?: string,
): Promise<AuthData> {
  const headers: Record<string, string> = token ? { Authorization: 'Bearer ' + token } : {}
  const r = await post(http, `${http.config.supabaseUrl}/auth/v1/${endpoint}`, { headers, body })
  const data = await bodyOf(r)
  if (!r.ok) throw new Error(authError(r.status, data))
  return data
}

/** a call to the gateway: its status and its answer */
export async function gatewayCall(
  http: CloudHttp,
  bearer: string,
  request: { action: string; payload: unknown },
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const headers = { Authorization: 'Bearer ' + bearer }
  const r = await post(http, `${http.config.supabaseUrl}/functions/v1/cyberdog-cloud`, { headers, body: request })
  return { ok: r.ok, status: r.status, data: await bodyOf(r) }
}

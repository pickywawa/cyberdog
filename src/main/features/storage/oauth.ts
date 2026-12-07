// OAuth 2.0 for the cloud drives: authorization code with PKCE through a loopback redirect, then refresh tokens.
// Only the refresh token is ever stored (encrypted by the caller); access tokens live in memory.
import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { storageError } from './backend'
import { readText, request } from './http'

const b64url = (b: Buffer) => b.toString('base64url')
const form = (o: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined && e[1] !== ''),
  ).toString()

type Json = Record<string, string | undefined>

async function postForm(url: string, params: Record<string, string | undefined>, agent?: http.Agent): Promise<Json> {
  const body = form(params)
  const headers = {
    ...{ 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    'content-length': String(Buffer.byteLength(body)),
  }
  const res = await request('POST', url, headers, body, agent)
  let j: Json
  try {
    j = JSON.parse(await readText(res))
  } catch {
    j = {}
  }
  if (res.statusCode === 200) return j
  const reason = (j.error_description || j.error || 'HTTP ' + res.statusCode).split('\r\n')[0]
  throw Object.assign(storageError('Authentication failure: ' + reason, 'EACCES'), { oauth: j.error })
}

export interface Provider {
  authUrl: string
  tokenUrl: string
  scope: string
  refreshScope?: string
  /** the loopback port registered with the provider (0: any) */
  port?: number
  params?: Record<string, string>
}

export interface OAuthApp {
  clientId: string
  clientSecret?: string
}

interface Code {
  code: string
  redirectUri: string
}

const PAGE = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>Cyberdog</title><body style="font:16px system-ui;text-align:center;margin-top:20vh">${text}</body>`

/** the single redirect of the sign-in, on the loopback interfaces */
class Callback {
  private readonly servers: http.Server[] = []
  private port = 0
  private settled = false
  private readonly timer: NodeJS.Timeout

  constructor(
    private readonly state: string,
    private readonly resolve: (code: Code) => void,
    private readonly reject: (error: Error) => void,
  ) {
    this.timer = setTimeout(() => this.finish(new Error('Authentication failure: sign-in timed out')), 5 * 60 * 1000)
  }

  listen(port: number, onListening: (port: number) => void): void {
    const first = http.createServer((req, res) => this.handle(req, res))
    first.on('error', error => this.finish(error))
    first.listen(port, '127.0.0.1', () => {
      this.servers.push(first)
      this.port = (first.address() as AddressInfo).port
      // browsers may resolve "localhost" to ::1
      const v6 = http.createServer((req, res) => this.handle(req, res))
      v6.on('error', () => {})
      v6.listen(this.port, '::1', () => this.servers.push(v6))
      onListening(this.port)
    })
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const u = new URL(req.url ?? '/', 'http://localhost')
    if (u.pathname !== '/callback') {
      res.statusCode = 404
      return void res.end()
    }
    res.setHeader('content-type', 'text/html; charset=utf-8')
    const code = u.searchParams.get('code')
    const ok = !!code && u.searchParams.get('state') === this.state
    res.end(
      PAGE(
        ok ? 'Signed in. You can close this tab and return to Cyberdog.' : 'Sign-in failed. You can close this tab.',
      ),
    )
    if (ok) return this.finish(null, { code, redirectUri: `http://localhost:${this.port}/callback` })
    const reason = u.searchParams.get('error_description') || u.searchParams.get('error') || 'sign-in cancelled'
    this.finish(new Error('Authentication failure: ' + reason))
  }

  finish(error: Error | null, value?: Code): void {
    if (this.settled) return
    this.settled = true
    clearTimeout(this.timer)
    // the browser receives the page first
    setTimeout(() => this.servers.forEach(s => (s.closeAllConnections?.(), s.close())), 200)
    if (error) this.reject(error)
    else this.resolve(value as Code)
  }
}

function waitForCode(port: number, state: string, onListening: (port: number) => void): Promise<Code> {
  return new Promise((resolve, reject) => {
    const callback = new Callback(state, resolve, reject)
    if (process.mas) return callback.finish(new Error('Cloud drive sign-in is not available in this edition.'))
    callback.listen(port, onListening)
  })
}

export interface Authorized {
  refreshToken: string
  accessToken: string
  expires: number
}

/** open(url) shows the sign-in page to the user */
export async function authorize(
  provider: Provider,
  app: OAuthApp,
  open: (url: string) => void,
  agent?: http.Agent,
): Promise<Authorized> {
  if (!app.clientId)
    throw new Error('No application (client) ID: register an application with the provider and enter its client ID')
  const verifier = b64url(crypto.randomBytes(48))
  const state = b64url(crypto.randomBytes(16))
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest())
  const result = await waitForCode(provider.port || 0, state, port => {
    const url = new URL(provider.authUrl)
    const params = {
      ...{ response_type: 'code', client_id: app.clientId, redirect_uri: `http://localhost:${port}/callback` },
      ...{ scope: provider.scope, state, code_challenge: challenge, code_challenge_method: 'S256' },
      ...provider.params,
    }
    for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v)
    open(url.href)
  })
  const j = await postForm(
    provider.tokenUrl,
    {
      ...{ grant_type: 'authorization_code', code: result.code, redirect_uri: result.redirectUri },
      ...{ client_id: app.clientId, client_secret: app.clientSecret, code_verifier: verifier },
    },
    agent,
  )
  if (!j.refresh_token) throw new Error('Authentication failure: the provider returned no refresh token')
  const expires = Date.now() + (Number(j.expires_in) || 3600) * 1000
  return { refreshToken: j.refresh_token, accessToken: j.access_token ?? '', expires }
}

export interface TokenOptions {
  /** called when the provider rotates the refresh token */
  onRefreshToken?(token: string): void
  /** the access token authorize() already obtained */
  first?: Pick<Authorized, 'accessToken' | 'expires'>
  agent?: http.Agent
}

export interface TokenSource {
  get(): Promise<string>
}

/** access tokens from a refresh token */
export function tokenSource(
  provider: Provider,
  app: OAuthApp,
  refreshToken: string,
  options: TokenOptions = {},
): TokenSource {
  const { onRefreshToken, first, agent } = options
  let current = first && { token: first.accessToken, expires: first.expires }
  let pending: Promise<string> | null = null
  const refresh = async () => {
    const j = await postForm(
      provider.tokenUrl,
      {
        ...{ grant_type: 'refresh_token', refresh_token: refreshToken },
        ...{ client_id: app.clientId, client_secret: app.clientSecret, scope: provider.refreshScope },
      },
      agent,
    )
    current = { token: j.access_token ?? '', expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 }
    if (j.refresh_token && j.refresh_token !== refreshToken) {
      refreshToken = j.refresh_token
      onRefreshToken?.(refreshToken)
    }
    return current.token
  }
  return {
    get() {
      if (current && current.expires - 60000 > Date.now()) return Promise.resolve(current.token)
      pending ??= refresh().finally(() => (pending = null))
      return pending
    },
  }
}

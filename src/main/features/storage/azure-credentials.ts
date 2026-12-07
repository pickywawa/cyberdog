// Microsoft Entra ID tokens for Azure Storage: service principal (client secret), device code sign-in for a public
// client app registration, or the Azure CLI (`az login`) when no application is configured. Tokens live in memory
// only and are renewed shortly before they expire.
import { exec } from 'node:child_process'
import { readText, request } from './http'

const SCOPE = 'https://storage.azure.com/.default'
const MARGIN = 5 * 60 * 1000
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

type Json = Record<string, string | undefined>

async function post(url: string, params: Record<string, string>): Promise<{ status: number; j: Json }> {
  const body = new URLSearchParams(params).toString()
  const headers = {
    'content-type': 'application/x-www-form-urlencoded',
    'content-length': String(Buffer.byteLength(body)),
  }
  const res = await request('POST', url, headers, body)
  let j: Json
  try {
    j = JSON.parse(await readText(res))
  } catch {
    j = {}
  }
  return { status: res.statusCode ?? 0, j }
}

const fail = (j: Json) =>
  new Error('Microsoft Entra ID: ' + (j.error_description || j.error || 'sign-in failed').split('\r\n')[0])

interface Token {
  token: string
  expires: number
  refresh?: string
}

const asToken = (j: Json): Token => ({
  token: j.access_token ?? '',
  expires: Date.now() + (Number(j.expires_in) || 3600) * 1000,
  refresh: j.refresh_token,
})

export interface DeviceCode {
  userCode: string
  url: string
  message: string
}

export interface EntraOptions {
  tenant?: string
  clientId?: string
  secret?: string
  onDeviceCode?(code: DeviceCode): void
  /** the authority base URL (tests) */
  login?: string
  /** the az runner (tests) */
  run?(command: string): Promise<string>
}

const runAz = (command: string): Promise<string> =>
  new Promise((resolve, reject) =>
    exec(command, { timeout: 60000, maxBuffer: 1e6, windowsHide: true }, (error, out) =>
      error
        ? reject(new Error('Azure CLI: run "az login" first (' + error.message.split('\n')[0] + ')'))
        : resolve(out),
    ),
  )

class EntraToken {
  private readonly login: string
  private readonly tenant: string
  private cached?: Token
  private pending: Promise<Token> | null = null

  constructor(private readonly opts: EntraOptions) {
    this.login = opts.login || 'https://login.microsoftonline.com'
    this.tenant = opts.tenant || (opts.secret ? '' : 'organizations')
  }

  async get(): Promise<string> {
    if (this.cached && this.cached.expires - MARGIN > Date.now()) return this.cached.token
    this.pending ??= this.acquire()
      .then(token => (this.cached = token))
      .finally(() => (this.pending = null))
    return (await this.pending).token
  }

  private endpoint(name: string): string {
    return `${this.login}/${this.tenant}/oauth2/v2.0/${name}`
  }

  private async acquire(): Promise<Token> {
    const { clientId, secret } = this.opts
    if (clientId && secret) {
      const params = { grant_type: 'client_credentials', client_id: clientId, client_secret: secret, scope: SCOPE }
      const r = await post(this.endpoint('token'), params)
      if (r.status !== 200) throw fail(r.j)
      return asToken(r.j)
    }
    if (!clientId) return this.azureCli()
    if (this.cached?.refresh) {
      const params = {
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: this.cached.refresh,
        scope: SCOPE,
      }
      const r = await post(this.endpoint('token'), params)
      if (r.status === 200) return asToken(r.j)
    }
    return this.deviceCode(clientId)
  }

  private async deviceCode(clientId: string): Promise<Token> {
    if (!this.opts.onDeviceCode) throw new Error('Microsoft Entra ID: interactive sign-in is not available')
    const start = await post(this.endpoint('devicecode'), { client_id: clientId, scope: SCOPE + ' offline_access' })
    if (start.status !== 200) throw fail(start.j)
    const { device_code = '', user_code = '', verification_uri = '', message = '' } = start.j
    this.opts.onDeviceCode({ userCode: user_code, url: verification_uri, message })
    const grant = { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code }
    return this.poll(grant, Number(start.j.interval) || 5, Number(start.j.expires_in) || 900)
  }

  /** asks for the token until the user signed in (seconds) */
  private async poll(grant: Record<string, string>, every: number, expiresIn: number): Promise<Token> {
    let interval = every * 1000
    const until = Date.now() + expiresIn * 1000
    while (Date.now() < until) {
      await sleep(interval)
      const r = await post(this.endpoint('token'), grant)
      if (r.status === 200) return asToken(r.j)
      if (r.j.error === 'slow_down') interval += 5000
      else if (r.j.error !== 'authorization_pending') throw fail(r.j)
    }
    throw new Error('Microsoft Entra ID: sign-in timed out')
  }

  private async azureCli(): Promise<Token> {
    const tenant = this.opts.tenant ? ` --tenant ${this.opts.tenant}` : ''
    const command = `az account get-access-token --resource https://storage.azure.com/ --output json${tenant}`
    const j = JSON.parse(await (this.opts.run || runAz)(command))
    const expires = j.expires_on ? Number(j.expires_on) * 1000 : Date.parse(j.expiresOn) || Date.now() + 30 * 60000
    return { token: j.accessToken, expires }
  }
}

export function entraToken(opts: EntraOptions): { get(): Promise<string> } {
  return new EntraToken(opts)
}

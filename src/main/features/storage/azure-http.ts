// Requests to an Azure storage service: SharedKey, SAS or bearer-token authorization, optional proxy.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import type { Part } from './backend'
import { encPath, expect, lengthOf, readText, request, statusError, val, type Headers } from './http'
import { agentFor, type Proxy } from './proxy'

export const AZ_VERSION = '2021-08-06'

export interface AzureConfig {
  url: string
  /** the container (Blob) or share (Files) when there is only one; otherwise they are the top-level folders */
  container?: string
  partSize?: number
  proxy?: Proxy
}

/** secret: the account key or a SAS token (?sv=...&sig=...); tokenProvider: Microsoft Entra ID tokens */
export interface AzureCredentials {
  account: string
  secret?: string
  token?: string
  tokenProvider?: { get(): Promise<string> }
}

export function azError(status: number, body: string) {
  const code = val(body || '', 'Code')
  const message = val(body || '', 'Message')
  const auth = status === 401 || status === 403 || code === 'AuthenticationFailed'
  const detail = `${code || 'HTTP ' + status}${message ? ': ' + message.split('\n')[0] : ''}`
  return statusError(status, auth, auth ? (code ?? '') : detail)
}

export interface AzureCall {
  query?: Record<string, string>
  headers?: Headers
  body?: string | Buffer
  file?: string
  range?: Pick<Part, 'start' | 'end'>
}

export const ok = (res: IncomingMessage, codes: number[]) => expect(res, codes, azError)
export const textOf = async (res: IncomingMessage, codes: number[]) => readText(await ok(res, codes))
export const done = async (res: IncomingMessage, codes: number[]) => void (await textOf(res, codes))

export class AzureHttp {
  readonly base: URL
  readonly basePath: string
  readonly sas: URLSearchParams | null
  private readonly agent

  constructor(
    cfg: AzureConfig,
    private readonly creds: AzureCredentials,
    private readonly version = AZ_VERSION,
    private readonly fixed: Headers = {},
  ) {
    this.base = new URL(cfg.url)
    this.basePath = this.base.pathname.replace(/\/+$/, '')
    this.agent = agentFor({ proxy: cfg.proxy }, this.base.protocol)
    const secret = creds.secret ?? ''
    this.sas = /(^|[?&])sig=/.test(secret) ? new URLSearchParams(secret.replace(/^\?/, '')) : null
  }

  urlOf(container: string, key: string, query: Record<string, string> = {}): URL {
    const path = container ? container + (key ? '/' + encPath(key) : '') : ''
    const u = new URL(`${this.base.origin}${this.basePath}/${path}`)
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v)
    if (this.sas) for (const [k, v] of this.sas) u.searchParams.set(k, v)
    return u
  }

  async call(method: string, container: string, key: string, options: AzureCall = {}): Promise<IncomingMessage> {
    const { query = {}, headers = {}, body, file, range } = options
    const u = this.urlOf(container, key, query)
    const length = await lengthOf(file, range, body)
    const h: Headers = {
      ...this.fixed,
      ...headers,
      'x-ms-version': this.version,
      'x-ms-date': new Date().toUTCString(),
    }
    if (method === 'PUT' || method === 'POST') h['content-length'] = String(length)
    const authorization = await this.authorization(method, u, h, { query, length })
    if (authorization) h.authorization = authorization
    const stream = file ? fs.createReadStream(file, range ?? {}) : body
    return request(method, u.href, h, stream, this.agent)
  }

  /** a bearer token, nothing with a SAS (it is in the URL), or the SharedKey signature */
  private async authorization(
    method: string,
    u: URL,
    h: Headers,
    { query, length }: { query: Record<string, string>; length: number },
  ) {
    if (this.creds.tokenProvider) return 'Bearer ' + (await this.creds.tokenProvider.get())
    if (this.sas) return undefined
    const xms = Object.keys(h)
      .filter(k => k.startsWith('x-ms-'))
      .sort()
      .map(k => `${k}:${String(h[k]).trim()}\n`)
      .join('')
    const params = Object.keys(query)
      .sort()
      .map(k => `\n${k.toLowerCase()}:${query[k]}`)
      .join('')
    const resource = `${xms}/${this.creds.account}${u.pathname}${params}`
    const lengthText = length ? String(length) : ''
    const fields = [
      method,
      '',
      '',
      lengthText,
      '',
      h['content-type'] || '',
      '',
      '',
      '',
      '',
      '',
      h.range || '',
      resource,
    ]
    return `SharedKey ${this.creds.account}:${this.signed(fields.join('\n'))}`
  }

  /** HMAC-SHA256 with the account key */
  signed(text: string): string {
    return crypto
      .createHmac('sha256', Buffer.from(this.creds.secret ?? '', 'base64'))
      .update(text, 'utf8')
      .digest('base64')
  }
}

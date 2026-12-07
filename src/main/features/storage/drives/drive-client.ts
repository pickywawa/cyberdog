// Authenticated HTTP for the cloud drive APIs: bearer token, JSON bodies, one retry on throttling.
import fs from 'node:fs'
import type http from 'node:http'
import type { IncomingMessage } from 'node:http'
import { storageError, type Part, type StorageError } from '../backend'
import { lengthOf, readText, request, type Headers } from '../http'
import type { Proxy } from '../proxy'
import type { TokenSource } from '../oauth'

export const enc = (s: string): string =>
  encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
export const encPath = (p: string): string => p.split('/').map(enc).join('/')
export const exists = (p: string): StorageError => storageError('File exists: ' + p, 'EEXIST')
/** HTTP headers are ASCII: the rest is escaped as JSON does */
export const ascii = (s: string): string =>
  s.replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))

function messageOf(status: number, body: string): string {
  let j: { error_summary?: string; error?: string | { message?: string } } = {}
  try {
    j = JSON.parse(body)
  } catch {
    // not JSON
  }
  const error = typeof j.error === 'string' ? j.error : ''
  return j.error_summary || (typeof j.error === 'object' ? j.error.message : '') || error || 'HTTP ' + status
}

function codeOf(status: number, message: string): string {
  if (status === 404 || /not_found/.test(message)) return 'ENOENT'
  return status === 401 ? 'EACCES' : 'EIO'
}

export function apiError(status: number, body: string): StorageError {
  const message = messageOf(status, body)
  return storageError(status === 401 ? 'Authentication failure: ' + message : message, codeOf(status, message), status)
}

export type JsonBody = Record<string, unknown>

export interface Send {
  headers?: Headers
  body?: string | Buffer | JsonBody
  file?: string
  range?: Pick<Part, 'start' | 'end'>
  /** the bearer token (not for pre-authenticated upload URLs) */
  auth?: boolean
}

const WITH_BODY = ['POST', 'PUT', 'PATCH']
const isRaw = (body: Send['body']): body is string | Buffer => typeof body === 'string' || Buffer.isBuffer(body)

/** a JSON body is serialized (and its type given) */
function encoded(body: Send['body'], h: Headers): string | Buffer | undefined {
  if (body === undefined || body === null) return undefined
  if (isRaw(body)) return body
  h['content-type'] ??= 'application/json'
  return JSON.stringify(body)
}

export class DriveClient {
  constructor(
    private readonly token: TokenSource,
    private readonly agent?: http.Agent,
  ) {}

  async send(method: string, url: string, options: Send = {}): Promise<IncomingMessage> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.once(method, url, options)
      if (![429, 503].includes(res.statusCode ?? 0) || attempt >= 3) return res
      res.resume()
      const seconds = Math.min(Number(res.headers['retry-after']) || 1, 5)
      await new Promise(resolve => setTimeout(resolve, seconds * 1000))
    }
  }

  private async once(method: string, url: string, { headers = {}, body, file, range, auth = true }: Send) {
    const h: Headers = { ...headers }
    if (auth) h.authorization = 'Bearer ' + (await this.token.get())
    const data = encoded(body, h)
    if (file || data !== undefined || WITH_BODY.includes(method))
      h['content-length'] = String(await lengthOf(file, range, data))
    const stream = file ? fs.createReadStream(file, range ?? {}) : data
    return request(method, url, h, stream, this.agent)
  }

  /** a JSON (or empty) response */
  async json<T = JsonBody>(res: IncomingMessage, codes = [200]): Promise<T> {
    const body = await readText(res)
    if (!codes.includes(res.statusCode ?? 0)) throw apiError(res.statusCode ?? 0, body)
    return (body ? JSON.parse(body) : null) as T
  }

  async ok(res: IncomingMessage, codes: number[]): Promise<IncomingMessage> {
    if (codes.includes(res.statusCode ?? 0)) return res
    throw apiError(res.statusCode ?? 0, await readText(res))
  }
}

/** the settings of a drive backend (tests override the endpoints and sizes) */
export interface DriveConfig {
  proxy?: Proxy
  api?: string
  content?: string
  upload?: string
  partSize?: number
  singleMax?: number
}

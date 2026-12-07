// WebDAV (Nextcloud, ownCloud, Apache, IIS…): Basic, Digest (RFC 7616) or bearer authentication, same-origin
// redirects only.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { notFound, type Backend, type Entry, type Stat } from './backend'
import { blocks, headerList, readAll, readText, request, statusError, text, val, type Headers, encPath } from './http'
import { agentFor, type Proxy } from './proxy'

const posix = path.posix

export interface DigestChallenge {
  realm: string
  nonce: string
  opaque?: string
  qop?: string
  algorithm?: string
  stale?: string
}

export interface DigestInput {
  user: string
  pass: string
  method: string
  uri: string
  nc: string
  cnonce: string
}

const quoted = (v: unknown) => `"${String(v).replace(/(["\\])/g, '\\$1')}"`

/** the RFC 7616 / 2617 Digest response */
export function digestHeader(challenge: DigestChallenge, { user, pass, method, uri, nc, cnonce }: DigestInput): string {
  const alg = (challenge.algorithm || 'MD5').toUpperCase()
  const H = (x: string) =>
    crypto
      .createHash(alg.startsWith('SHA-256') ? 'sha256' : 'md5')
      .update(x)
      .digest('hex')
  let ha1 = H(`${user}:${challenge.realm}:${pass}`)
  if (alg.endsWith('-SESS')) ha1 = H(`${ha1}:${challenge.nonce}:${cnonce}`)
  const ha2 = H(`${method}:${uri}`)
  const qop = challenge.qop?.split(',').some(x => x.trim() === 'auth') ? 'auth' : ''
  const response = qop
    ? H(`${ha1}:${challenge.nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : H(`${ha1}:${challenge.nonce}:${ha2}`)
  const fields = [
    ...[`Digest username=${quoted(user)}`, `realm=${quoted(challenge.realm)}`, `nonce=${quoted(challenge.nonce)}`],
    ...[`uri=${quoted(uri)}`, `algorithm=${alg}`, `response=${quoted(response)}`],
    ...(challenge.opaque ? [`opaque=${quoted(challenge.opaque)}`] : []),
    ...(qop ? [`qop=auth`, `nc=${nc}`, `cnonce=${quoted(cnonce)}`] : []),
  ]
  return fields.join(', ')
}

function challengeOf(value: string): DigestChallenge | null {
  const c: Record<string, string> = {}
  for (const m of value.replace(/^\s*Digest\s+/i, '').matchAll(/(\w+)=(?:"((?:[^"\\]|\\.)*)"|([^,\s]*))/g))
    c[(m[1] ?? '').toLowerCase()] = (m[2] ?? m[3] ?? '').replace(/\\(.)/g, '$1')
  return c.realm && c.nonce ? (c as unknown as DigestChallenge) : null
}

const isSha256 = (c: DigestChallenge) => Number(/sha-256/i.test(c.algorithm || ''))

/** the strongest Digest challenge among the WWW-Authenticate headers (SHA-256 before MD5), or null */
export function parseDigest(headers: string | string[] | undefined): DigestChallenge | null {
  const found = headerList(headers)
    .filter(h => /^\s*Digest\s/i.test(h))
    .map(challengeOf)
    .filter((c): c is DigestChallenge => !!c)
  return found.sort((x, y) => isSha256(y) - isSha256(x))[0] || null
}

export interface DavConfig {
  url: string
  proxy?: Proxy
  insecureTls?: boolean
  authMethod?: 'auto' | 'basic' | 'digest' | 'bearer' | string
}

/** secret: the password or the bearer token */
export interface DavCredentials {
  user: string
  secret: string
}

interface DavCall {
  headers?: Headers
  body?: string | Buffer
  file?: string
}

const PROPFIND =
  '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>'
const REDIRECTS = [301, 302, 307, 308]

class WebDav implements Backend {
  private readonly base: URL
  private readonly basePath: string
  private readonly baseDecoded: string
  private readonly agent
  /** preemptive for basic and bearer; with auto and digest the first 401 decides (credentials are never sent before
   * the server asks) */
  private scheme: 'basic' | 'bearer' | 'digest' | null
  private challenge: DigestChallenge | null = null
  private nc = 0

  constructor(
    private readonly cfg: DavConfig,
    private readonly creds: DavCredentials,
  ) {
    this.base = new URL(cfg.url)
    this.basePath = this.base.pathname.replace(/\/+$/, '')
    this.baseDecoded = decodeURIComponent(this.basePath)
    this.agent = agentFor({ proxy: cfg.proxy, insecure: cfg.insecureTls }, this.base.protocol)
    this.scheme = cfg.authMethod === 'basic' || cfg.authMethod === 'bearer' ? cfg.authMethod : null
  }

  private urlOf(p: string): string {
    return this.base.origin + this.basePath + (p === '/' ? '' : encPath(p))
  }

  private authFor(method: string, url: string): string | undefined {
    const { user, secret } = this.creds
    if (this.scheme === 'basic') return 'Basic ' + Buffer.from(`${user}:${secret}`).toString('base64')
    if (this.scheme === 'bearer') return 'Bearer ' + secret
    if (this.scheme !== 'digest' || !this.challenge) return undefined
    const u = new URL(url)
    const nc = String(++this.nc).padStart(8, '0')
    const cnonce = crypto.randomBytes(8).toString('hex')
    return digestHeader(this.challenge, { user, pass: secret, method, uri: u.pathname + u.search, nc, cnonce })
  }

  /** after a 401: whether to ask again with another scheme (or a fresh Digest challenge) */
  private retryScheme(res: IncomingMessage): boolean {
    if (this.cfg.authMethod === 'bearer') return false
    const offered = headerList(res.headers['www-authenticate'])
    const digest = this.cfg.authMethod === 'basic' ? null : parseDigest(offered)
    // a 401 without a challenge: Basic is assumed
    const basic = !offered.length || offered.some(x => /^\s*Basic/i.test(x))
    let next: 'digest' | 'basic' | null = basic ? 'basic' : null
    if (digest) next = 'digest'
    const fresh = !!digest && (digest.stale === 'true' || digest.nonce !== this.challenge?.nonce)
    if (!next || (next === this.scheme && !fresh)) return false
    Object.assign(this, { scheme: next, challenge: digest, nc: 0 })
    return true
  }

  private async call(method: string, p: string, { headers = {}, body, file }: DavCall = {}): Promise<IncomingMessage> {
    let url = this.urlOf(p)
    let retried = false
    for (let hops = 0; hops < 6; hops++) {
      const h = this.headersFor(method, url, { headers, body, file })
      const res = await request(method, url, h, file ? fs.createReadStream(file) : body, this.agent)
      if (res.statusCode === 401 && !retried && this.retryScheme(res)) {
        res.resume()
        retried = true
        continue
      }
      const next = this.sameOriginRedirect(res, url)
      if (!next) return res
      res.resume()
      url = next
    }
    throw new Error('Too many redirects')
  }

  private headersFor(method: string, url: string, { headers = {}, body, file }: DavCall): Headers {
    const h: Headers = { ...headers }
    const authorization = this.authFor(method, url)
    if (authorization) h.authorization = authorization
    if (file) h['content-length'] = String(fs.statSync(file).size)
    else if (method === 'PUT') h['content-length'] = String(Buffer.byteLength(body || ''))
    return h
  }

  /** credentials must not follow a redirect to another host */
  private sameOriginRedirect(res: IncomingMessage, url: string): string | null {
    if (!REDIRECTS.includes(res.statusCode ?? 0) || !res.headers.location) return null
    const to = new URL(res.headers.location, url)
    return to.origin === this.base.origin ? to.href : null
  }

  private async ok(res: IncomingMessage, codes: number[]): Promise<IncomingMessage> {
    if (codes.includes(res.statusCode ?? 0)) return res
    await readAll(res)
    const status = res.statusCode ?? 0
    throw status === 404 ? notFound('') : statusError(status, status === 401, status === 401 ? '' : 'HTTP ' + status)
  }

  private async done(p: string, method: string, codes: number[], options?: DavCall): Promise<void> {
    await readAll(await this.ok(await this.call(method, p, options), codes))
  }

  private async propfind(p: string, depth: string): Promise<Array<Stat & { path: string }>> {
    const headers = { depth, 'content-type': 'application/xml' }
    const res = await this.ok(await this.call('PROPFIND', p, { headers, body: PROPFIND }), [207])
    return blocks(await readText(res), 'response').map(r => {
      const href = decodeURIComponent(new URL(text(r, 'href').trim(), this.base).pathname)
      const relative = href.startsWith(this.baseDecoded) ? href.slice(this.baseDecoded.length) : href
      return {
        ...{ path: relative.replace(/\/+$/, '') || '/', dir: /<(?:[\w-]+:)?collection\b/.test(r) },
        ...{ size: Number(val(r, 'getcontentlength')) || 0, mtime: Date.parse(val(r, 'getlastmodified') ?? '') || 0 },
      }
    })
  }

  async ping(): Promise<void> {
    await this.propfind('/', '0')
  }

  async stat(p: string): Promise<Stat> {
    const entry = (await this.propfind(p, '0'))[0]
    if (!entry) throw notFound(p)
    return entry
  }

  async list(p: string): Promise<Entry[]> {
    return (await this.propfind(p, '1'))
      .filter(e => posix.dirname(e.path) === p && e.path !== p)
      .map(e => ({ ...e, name: posix.basename(e.path) }))
  }

  mkdir(p: string): Promise<void> {
    return this.done(p, 'MKCOL', [201])
  }

  remove(p: string): Promise<void> {
    return this.done(p, 'DELETE', [200, 202, 204])
  }

  move(a: string, b: string): Promise<void> {
    return this.done(a, 'MOVE', [201, 204], { headers: { destination: this.urlOf(b), overwrite: 'F' } })
  }

  put(p: string, body: Buffer | string): Promise<void> {
    return this.done(p, 'PUT', [200, 201, 204], { body })
  }

  putFile(p: string, file: string): Promise<void> {
    return this.done(p, 'PUT', [200, 201, 204], { file })
  }

  async get(p: string, start = 0): Promise<Readable> {
    return this.ok(await this.call('GET', p, start ? { headers: { range: `bytes=${start}-` } } : {}), [200, 206])
  }
}

export function dav(cfg: DavConfig, creds: DavCredentials): Backend {
  return new WebDav(cfg, creds)
}

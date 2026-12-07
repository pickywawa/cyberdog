// WebDAV storage: authentication (Basic, Digest, Bearer) against a local server, and redirects.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { digestHeader, open, parseDigest } from '../../../src/main/features/storage/object-storage'

type Storage = Awaited<ReturnType<typeof open>>

const statOf = (storage: Storage, path: string) =>
  new Promise<unknown>((resolve, reject) =>
    (storage as unknown as { stat(p: string, cb: (e: Error | null, v?: unknown) => void): void }).stat(path, (e, v) =>
      e ? reject(e) : resolve(v),
    ),
  )
const listen = (server: http.Server) =>
  new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)))

const MULTISTATUS = (href: string) =>
  `<d:multistatus xmlns:d="DAV:"><d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>`

describe('Digest', () => {
  it('computes the response of the RFC 2617 example', () => {
    const header = digestHeader(
      {
        realm: 'testrealm@host.com',
        nonce: 'dcd98b7102dd2f0e8b11d0f600bfb0c093',
        opaque: '5ccc069c403ebaf9f0171e9517f40e41',
        qop: 'auth,auth-int',
      },
      {
        user: 'Mufasa',
        pass: 'Circle Of Life',
        method: 'GET',
        uri: '/dir/index.html',
        nc: '00000001',
        cnonce: '0a4f113b',
      },
    )
    expect(header).toContain('response="6629fae49393a05397450978507c4ef1"')
  })

  it('prefers SHA-256 among the challenges, and ignores Basic', () => {
    const challenges = [
      'Basic realm="x"',
      'Digest realm="r", nonce="a", algorithm=MD5',
      'Digest realm="r", nonce="b", algorithm=SHA-256, qop="auth"',
    ]
    expect(parseDigest(challenges)?.nonce).toBe('b')
    expect(parseDigest(['Basic realm="x"'])).toBeNull()
  })
})

describe('WebDAV server', () => {
  const requests: string[] = []
  let otherHits = 0
  let digestAccepted = 0
  const nonces = new Set<string>()
  let port = 0
  let otherPort = 0
  // another origin that a redirect must never reach with credentials
  const other = http.createServer((_req, res) => {
    otherHits++
    res.end()
  })

  function digestChallenge(res: http.ServerResponse) {
    const nonce = crypto.randomBytes(8).toString('hex')
    nonces.add(nonce)
    res.statusCode = 401
    res.setHeader('www-authenticate', [
      `Digest realm="dav", nonce="${nonce}", qop="auth", algorithm=MD5`,
      `Digest realm="dav", nonce="${nonce}", qop="auth", algorithm=SHA-256`,
    ])
    res.end()
  }

  /** true when the request carries the right Digest answer (SHA-256 only) */
  function digestOk(req: http.IncomingMessage, auth: string): boolean {
    if (!auth.startsWith('Digest ')) return false
    const p = Object.fromEntries(
      [...auth.slice(7).matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)].map(m => [m[1], m[2] ?? m[3]]),
    ) as Record<string, string>
    const expected = digestHeader(
      { realm: 'dav', nonce: p.nonce, qop: 'auth', algorithm: p.algorithm },
      { user: 'me', pass: 'pw', method: req.method ?? '', uri: req.url ?? '', nc: p.nc, cnonce: p.cnonce },
    )
    return nonces.has(p.nonce ?? '') && auth === expected && p.algorithm === 'SHA-256'
  }

  /** answers 401 (and true) when the request is not authenticated for its path */
  function refused(req: http.IncomingMessage, res: http.ServerResponse, auth: string): boolean {
    const url = req.url ?? ''
    if (url.startsWith('/bearer')) {
      if (auth === 'Bearer tok123') return false
      res.statusCode = 401
    } else if (url.startsWith('/digest')) {
      if (digestOk(req, auth)) return (void digestAccepted++, false)
      digestChallenge(res)
      return true
    } else {
      if (auth === 'Basic ' + Buffer.from('me:pw').toString('base64')) return false
      res.setHeader('www-authenticate', 'Basic realm="dav"')
      res.statusCode = 401
    }
    res.end()
    return true
  }

  function redirect(res: http.ServerResponse, location: string) {
    res.statusCode = location.startsWith('http') ? 302 : 301
    res.setHeader('location', location)
    res.end()
  }

  const dav = http.createServer((req, res) => {
    const auth = req.headers.authorization || ''
    const url = req.url ?? ''
    requests.push(`${req.method} ${url} ${auth.split(' ')[0]}`)
    req.resume()
    if (url.startsWith('/redirect-away')) return redirect(res, `http://127.0.0.1:${otherPort}/`)
    if (url === '/slash') return redirect(res, '/slash/')
    if (refused(req, res, auth)) return
    res.statusCode = 207
    res.end(MULTISTATUS(url.replace(/\/?$/, '/')))
  })
  const url = (path: string) => `http://127.0.0.1:${port}${path}`

  beforeAll(async () => {
    otherPort = await listen(other)
    port = await listen(dav)
  })
  afterAll(() => {
    for (const server of [dav, other]) {
      server.closeAllConnections()
      server.close()
    }
  })

  it('sends Basic credentials at once when chosen, after the first 401 with auto', async () => {
    requests.length = 0
    await open({ type: 'webdav', url: url('/basic'), user: 'me', authMethod: 'basic' }, 'pw')
    expect(
      requests.every(r => r.endsWith('Basic')),
      requests.join(),
    ).toBe(true)
    requests.length = 0
    await open({ type: 'webdav', url: url('/basic'), user: 'me' }, 'pw')
    // auto sends no credential before the server asks
    expect(requests.map(r => r.split(' ').at(-1))).toEqual(['', 'Basic'])
    await expect(open({ type: 'webdav', url: url('/basic'), user: 'me' }, 'wrong')).rejects.toThrow(
      /Authentication failure/,
    )
  })

  it('answers the Digest challenge with SHA-256, then reuses the nonce with a growing counter', async () => {
    digestAccepted = 0
    const storage = await open({ type: 'webdav', url: url('/digest'), user: 'me' }, 'pw')
    expect(digestAccepted).toBe(1)
    await statOf(storage, '/')
    expect(digestAccepted).toBe(2)
    await expect(open({ type: 'webdav', url: url('/digest'), user: 'me' }, 'bad')).rejects.toThrow(
      /Authentication failure/,
    )
    await open({ type: 'webdav', url: url('/digest'), user: 'me', authMethod: 'digest' }, 'pw')
  })

  it('sends a Bearer token', async () => {
    await open({ type: 'webdav', url: url('/bearer'), authMethod: 'bearer' }, 'tok123')
    await expect(open({ type: 'webdav', url: url('/bearer'), authMethod: 'bearer' }, 'nope')).rejects.toThrow(
      /Authentication failure/,
    )
  })

  it('follows a redirect on the same origin, never to another one', async () => {
    await open({ type: 'webdav', url: url('/slash'), user: 'me', authMethod: 'basic' }, 'pw')
    await expect(
      open({ type: 'webdav', url: url('/redirect-away'), user: 'me', authMethod: 'basic' }, 'pw'),
    ).rejects.toThrow(/HTTP 302|EIO|302/)
    expect(otherHits).toBe(0)
  })
})

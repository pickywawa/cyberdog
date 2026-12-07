// Object storage: the AWS signatures (reference vectors of the AWS documentation), the storage fields a server
// form saves, WebDAV and S3 against in-memory servers, the AWS profiles and the bucket region redirect.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { awsCredentials } from '../../../src/main/features/storage/aws-credentials'
import { open, presign, s3, sign } from '../../../src/main/features/storage/object-storage'
import { storageFields } from '../../../src/shared/servers/server-type'
import { bodyOf, call, listen, stop } from './storage-harness'

const AWS_KEY = 'AKIAIOSFODNN7EXAMPLE'
const AWS_SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
const AWS_DATE = new Date('2013-05-24T00:00:00Z')

/** the fields of a valid draft */
const fields = (draft: Record<string, unknown>) => storageFields(draft)!

describe('AWS signatures', () => {
  it('signs a ranged GET as the SigV4 reference does', () => {
    const headers = sign({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      headers: { range: 'bytes=0-9' },
      payload: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      accessKey: AWS_KEY,
      secret: AWS_SECRET,
      date: AWS_DATE,
    })
    expect(headers.authorization).toMatch(/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/)
  })

  it('presigns a URL as the reference does', () => {
    const url = presign({
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      region: 'us-east-1',
      accessKey: AWS_KEY,
      secret: AWS_SECRET,
      expires: 86400,
      date: AWS_DATE,
    })
    expect(url).toMatch(/Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/)
  })

  it('shares a link for at most a week, with the session token', async () => {
    const backend = s3(
      { url: 'https://s3.eu-west-1.amazonaws.com', region: 'eu-west-1', bucket: 'bkt' },
      { accessKey: 'ak', secret: 'sk', token: 'tok' },
    )
    const link = new URL(await backend.link!('/a b.txt', 999999999))
    expect(link.pathname).toBe('/bkt/a%20b.txt')
    expect(link.searchParams.get('X-Amz-Expires')).toBe('604800')
    expect(link.searchParams.get('X-Amz-Security-Token')).toBe('tok')
  })
})

describe('storage fields', () => {
  it('fills an S3 server from its region', () => {
    expect(storageFields({ type: 's3', region: 'eu-west-1' })).toEqual({
      type: 's3',
      url: 'https://s3.eu-west-1.amazonaws.com',
      region: 'eu-west-1',
      bucket: '',
      preset: '',
      virtualHost: false,
      profile: '',
      proxyType: 'none',
      proxyHost: '',
      proxyPort: '',
      proxyUser: '',
      host: 's3.eu-west-1.amazonaws.com',
      port: 443,
    })
    expect(storageFields({ type: 'ssh' })).toBeNull()
  })

  it('applies the S3 presets and refuses an unknown one', () => {
    expect(fields({ type: 's3', preset: 'scaleway' }).url).toBe('https://s3.fr-par.scw.cloud')
    expect(fields({ type: 's3', preset: 'gcs' }).region).toBe('auto')
    expect(fields({ type: 's3', preset: 'do', region: 'ams3' }).url).toBe('https://ams3.digitaloceanspaces.com')
    const custom = { type: 's3', preset: 'wasabi', url: 'https://custom.example.com', virtualHost: true }
    expect(fields(custom).virtualHost).toBe(true)
    expect(() => storageFields({ type: 's3', preset: 'nope' })).toThrow(/invalid_server/)
  })

  it('defaults the FTP port from its security, and checks both', () => {
    expect(storageFields({ type: 'ftp', host: 'ftp.example.com' })).toEqual({
      type: 'ftp',
      host: 'ftp.example.com',
      port: 21,
      security: 'explicit',
      insecureTls: false,
      proxyType: 'none',
      proxyHost: '',
      proxyPort: '',
      proxyUser: '',
    })
    expect(fields({ type: 'ftp', host: 'h', security: 'implicit' }).port).toBe(990)
    expect(() => storageFields({ type: 'ftp', host: 'h', port: 70000 })).toThrow(/invalid_server/)
    expect(() => storageFields({ type: 'ftp', host: 'h', security: 'x' })).toThrow(/invalid_server/)
  })

  it('derives the Azure endpoints from the account', () => {
    expect(fields({ type: 'azure', user: 'MyAcct' }).url).toBe('https://myacct.blob.core.windows.net')
    expect(fields({ type: 'azurefiles', user: 'MyAcct' }).url).toBe('https://myacct.file.core.windows.net')
    expect(() => storageFields({ type: 'azure', user: 'a/b' })).toThrow(/invalid_server/)
  })

  it('requires the share of an SMB server', () => {
    expect(storageFields({ type: 'smb', host: 'nas', bucket: 'docs' })).toEqual({
      type: 'smb',
      host: 'nas',
      port: 445,
      bucket: 'docs',
      domain: '',
    })
    expect(() => storageFields({ type: 'smb', host: 'nas' })).toThrow(/invalid_server/)
  })

  it('keeps the cloud drive application settings', () => {
    expect(fields({ type: 'dropbox', clientId: 'abc123' }).clientId).toBe('abc123')
    expect(fields({ type: 'onedrive', tenant: 'contoso.com' }).tenant).toBe('contoso.com')
    expect(() => storageFields({ type: 'gdrive', clientId: 'a b' })).toThrow(/invalid_server/)
  })

  it('checks a WebDAV address, its login method and its certificate option', () => {
    expect(() => storageFields({ type: 'webdav', url: 'ftp://x' })).toThrow(/invalid_server/)
    expect(() => storageFields({ type: 'webdav', url: 'https://u:p@x' })).toThrow(/invalid_server/)
    expect(fields({ type: 'webdav', url: 'https://d.example.com/dav' }).authMethod).toBe('auto')
    const digest = { type: 'webdav', url: 'https://d.example.com', authMethod: 'digest', insecureTls: true }
    expect(fields(digest).insecureTls).toBe(true)
    // only meaningful over https
    expect(fields({ type: 'webdav', url: 'http://d.example.com', insecureTls: true }).insecureTls).toBe(false)
    const ntlm = { type: 'webdav', url: 'https://d.example.com', authMethod: 'ntlm' }
    expect(() => storageFields(ntlm)).toThrow(/invalid_server/)
  })

  it('checks a proxy, and leaves SMB to the operating system', () => {
    const socks = { type: 'ftp', host: 'h', proxyType: 'socks5', proxyHost: 'p.example.com', proxyUser: 'u' }
    expect(fields(socks).proxyPort).toBe(1080)
    expect(fields({ type: 's3', proxyType: 'http', proxyHost: 'p', proxyPort: '3128' }).proxyPort).toBe(3128)
    expect(() => storageFields({ type: 's3', proxyType: 'http' })).toThrow(/invalid_server/)
    expect(() => storageFields({ type: 's3', proxyType: 'ftp', proxyHost: 'p' })).toThrow(/invalid_server/)
    const smb = { type: 'smb', host: 'nas', bucket: 'docs', proxyType: 'http', proxyHost: 'p' }
    expect(fields(smb).proxyType).toBeUndefined()
  })
})

describe('WebDAV', () => {
  const files = new Map<string, Buffer | null>([
    ['/dir', null],
    ['/dir/a.txt', Buffer.from('hello')],
  ])
  const entry = (k: string) => {
    const file = files.get(k)
    const type = file
      ? `<d:resourcetype/><d:getcontentlength>${file.length}</d:getcontentlength>`
      : '<d:resourcetype><d:collection/></d:resourcetype>'
    return `<d:response><d:href>${k}${file === null ? '/' : ''}</d:href><d:propstat><d:prop>${type}</d:prop></d:propstat></d:response>`
  }
  const propfind = (p: string, depth: string, res: http.ServerResponse) => {
    if (p !== '/' && !files.has(p)) {
      res.statusCode = 404
      return res.end()
    }
    const level = p === '/' ? 2 : p.split('/').length + 1
    const kids = [...files.keys()].filter(k => (p === '/' || k.startsWith(p + '/')) && k.split('/').length === level)
    res.statusCode = 207
    res.end(`<d:multistatus xmlns:d="DAV:">${[p, ...(depth === '1' ? kids : [])].map(entry).join('')}</d:multistatus>`)
  }
  const server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(req.url ?? '/')
    if (req.headers.authorization !== 'Basic ' + Buffer.from('me:pw').toString('base64')) {
      res.statusCode = 401
      return res.end()
    }
    const body = await bodyOf(req)
    if (req.method === 'PROPFIND') return propfind(p, String(req.headers.depth), res)
    if (req.method === 'PUT') files.set(p, body)
    if (req.method === 'DELETE') files.delete(p)
    if (req.method === 'GET' && files.get(p)) return res.end(files.get(p))
    res.statusCode = req.method === 'PUT' ? 201 : req.method === 'DELETE' ? 204 : 404
    res.end()
  })
  const tmp = path.join(os.tmpdir(), 'cd-dav-' + process.pid)
  let url = ''

  beforeAll(async () => {
    url = `http://127.0.0.1:${await listen(server)}`
  })
  afterAll(() => {
    stop(server)
    fs.rmSync(tmp, { force: true })
  })

  it('refuses a wrong password', async () => {
    await expect(open({ type: 'webdav', url, user: 'me' }, 'bad')).rejects.toThrow(/Authentication failure/)
  })

  it('lists, downloads, uploads and deletes', async () => {
    const s = await open({ type: 'webdav', url, user: 'me' }, 'pw')
    const listed = (await call(s, 'readdir', '/dir')) as Array<{ filename: string }>
    expect(listed.map(e => e.filename)).toEqual(['a.txt'])
    await call(s, 'fastGet', '/dir/a.txt', tmp)
    expect(fs.readFileSync(tmp, 'utf8')).toBe('hello')
    fs.writeFileSync(tmp, 'bye')
    await call(s, 'fastPut', tmp, '/dir/b.txt')
    expect(files.get('/dir/b.txt')?.toString()).toBe('bye')
    await call(s, 'unlink', '/dir/b.txt')
    expect(files.has('/dir/b.txt')).toBe(false)
  })
})

describe('S3', () => {
  const objects = new Map<string, Buffer>()
  const parts = new Map<number, Buffer>()
  const etags: string[][] = []
  let signedTokens = 0
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://x')
    const key = decodeURIComponent(u.pathname).replace(/^\/bkt\//, '')
    if (req.headers['x-amz-security-token'] === 'tok' && /x-amz-security-token/.test(req.headers.authorization ?? ''))
      signedTokens++
    const body = await bodyOf(req)
    const part = Number(u.searchParams.get('partNumber'))
    if (req.method === 'POST' && u.searchParams.has('uploads'))
      return res.end('<InitiateMultipartUploadResult><UploadId>u1</UploadId></InitiateMultipartUploadResult>')
    if (req.method === 'PUT' && part) {
      parts.set(part, body)
      res.setHeader('etag', `"e${part}"`)
      return res.end()
    }
    if (req.method === 'POST' && u.searchParams.get('uploadId')) {
      etags.push([...body.toString().matchAll(/<ETag>(.*?)<\/ETag>/g)].map(m => m[1] ?? ''))
      objects.set(key, Buffer.concat([...parts.keys()].sort().map(n => parts.get(n)!)))
      return res.end('<CompleteMultipartUploadResult></CompleteMultipartUploadResult>')
    }
    if (req.method === 'PUT') {
      objects.set(key, body)
      return res.end()
    }
    if (req.method === 'GET' && u.searchParams.has('list-type')) {
      const contents = [...objects].map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`)
      return res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${contents.join('')}</ListBucketResult>`)
    }
    res.statusCode = 404
    res.end()
  })
  const file = path.join(os.tmpdir(), 'cd-s3-' + process.pid)
  let backend: ReturnType<typeof s3>

  beforeAll(async () => {
    const url = `http://127.0.0.1:${await listen(server)}`
    backend = s3(
      { url, region: 'us-east-1', bucket: 'bkt', partSize: 10 },
      { accessKey: 'ak', secret: 'sk', token: 'tok' },
    )
  })
  afterAll(() => {
    stop(server)
    fs.rmSync(file, { force: true })
  })

  it('signs the session token', async () => {
    await backend.ping()
    expect(signedTokens).toBeGreaterThan(0)
  })

  it('uploads a large file in parts, in order', async () => {
    fs.writeFileSync(file, 'abcdefghij'.repeat(3) + 'xyz')
    await backend.putFile('/big.bin', file)
    expect(etags).toEqual([['"e1"', '"e2"', '"e3"', '"e4"']])
    expect(objects.get('big.bin')?.toString()).toBe('abcdefghij'.repeat(3) + 'xyz')
  })

  it('uploads a small file in one request', async () => {
    fs.writeFileSync(file, 'small')
    await backend.putFile('/small.bin', file)
    expect(etags).toHaveLength(1)
    expect(objects.get('small.bin')?.toString()).toBe('small')
  })

  it('follows the bucket real region once, then remembers it', async () => {
    const scopes: string[] = []
    const redirecting = http.createServer((req, res) => {
      scopes.push(/Credential=[^/]+\/\d+\/([^/]+)\//.exec(req.headers.authorization ?? '')?.[1] ?? '')
      if (scopes.length === 1) {
        res.statusCode = 301
        res.setHeader('x-amz-bucket-region', 'eu-west-3')
        return res.end('<Error><Code>PermanentRedirect</Code></Error>')
      }
      res.end('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>')
    })
    try {
      const url = `http://127.0.0.1:${await listen(redirecting)}`
      const moved = s3({ url, region: 'us-east-1', bucket: 'bkt' }, { accessKey: 'a', secret: 'b' })
      await moved.ping()
      await moved.ping()
      expect(scopes).toEqual(['us-east-1', 'eu-west-3', 'eu-west-3'])
    } finally {
      stop(redirecting)
    }
  })
})

describe('AWS profiles', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-aws-'))
  const ssoCache = path.join(
    home,
    '.aws',
    'sso',
    'cache',
    crypto.createHash('sha1').update('corp').digest('hex') + '.json',
  )
  const inAnHour = () => new Date(Date.now() + 3600e3).toISOString()
  let stsCalls = 0
  let cloudUrl = ''

  const assumeRole = (req: http.IncomingMessage, body: Buffer, res: http.ServerResponse) => {
    stsCalls++
    const form = new URLSearchParams(body.toString())
    const signedByDefault = /Credential=AK1\/\d{8}\/us-east-1\/sts\/aws4_request/.test(req.headers.authorization ?? '')
    if (
      form.get('Action') !== 'AssumeRole' ||
      form.get('RoleArn') !== 'arn:aws:iam::123456789012:role/dev' ||
      !signedByDefault
    ) {
      res.statusCode = 400
      return res.end()
    }
    const credentials = `<AccessKeyId>RA</AccessKeyId><SecretAccessKey>RS</SecretAccessKey><SessionToken>RT</SessionToken><Expiration>${inAnHour()}</Expiration>`
    res.end(
      `<AssumeRoleResponse><AssumeRoleResult><Credentials>${credentials}</Credentials></AssumeRoleResult></AssumeRoleResponse>`,
    )
  }
  const ssoPortal = (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x')
    const allowed =
      req.headers['x-amz-sso_bearer_token'] === 'sso-token' &&
      u.searchParams.get('role_name') === 'Admin' &&
      u.searchParams.get('account_id') === '111122223333'
    if (!allowed) {
      res.statusCode = 401
      return res.end('{}')
    }
    const roleCredentials = {
      accessKeyId: 'SA',
      secretAccessKey: 'SS',
      sessionToken: 'ST',
      expiration: Date.now() + 3600e3,
    }
    res.end(JSON.stringify({ roleCredentials }))
  }
  const cloud = http.createServer(async (req, res) => {
    const body = await bodyOf(req)
    if (req.method === 'POST') assumeRole(req, body, res)
    else ssoPortal(req, res)
  })
  const aws = (name: string, opts: { env?: Record<string, string> } = {}) =>
    awsCredentials(name, { home, env: {}, stsUrl: cloudUrl, ssoUrl: cloudUrl, ...opts }).get()

  beforeAll(async () => {
    cloudUrl = `http://127.0.0.1:${await listen(cloud)}`
    fs.mkdirSync(path.dirname(ssoCache), { recursive: true })
    const proc = path.join(home, 'proc.js')
    fs.writeFileSync(
      proc,
      `console.log(JSON.stringify({ Version: 1, AccessKeyId: 'PA', SecretAccessKey: 'PS', SessionToken: 'PT', Expiration: new Date(Date.now() + 3600e3).toISOString() }))`,
    )
    fs.writeFileSync(
      path.join(home, '.aws', 'credentials'),
      '[default]\naws_access_key_id = AK1\naws_secret_access_key = S1\n\n[tmp]\naws_access_key_id = AK2\naws_secret_access_key = S2\naws_session_token = T2\n',
    )
    fs.writeFileSync(
      path.join(home, '.aws', 'config'),
      [
        '[default]\nregion = eu-west-1',
        `[profile proc]\ncredential_process = "${process.execPath}" "${proc}"`,
        '[profile role]\nrole_arn = arn:aws:iam::123456789012:role/dev\nsource_profile = default\nregion = us-east-1',
        '[profile sso]\nsso_session = corp\nsso_account_id = 111122223333\nsso_role_name = Admin',
        '[sso-session corp]\nsso_start_url = https://corp.awsapps.com/start\nsso_region = eu-west-1',
        '[profile loop]\nrole_arn = arn:aws:iam::1:role/x\nsource_profile = loop',
      ].join('\n\n') + '\n',
    )
  })
  afterAll(() => {
    stop(cloud)
    fs.rmSync(home, { recursive: true, force: true })
  })

  it('reads static keys, the default profile when none is named, and a session token', async () => {
    expect(await aws('default')).toEqual({ accessKey: 'AK1', secret: 'S1', token: undefined })
    expect(await aws('')).toEqual({ accessKey: 'AK1', secret: 'S1', token: undefined })
    expect((await aws('tmp')).token).toBe('T2')
  })

  it('runs a credential_process', async () => {
    expect((await aws('proc')).accessKey).toBe('PA')
  })

  it('assumes a role through STS, and caches the temporary keys', async () => {
    const role = awsCredentials('role', { home, env: {}, stsUrl: cloudUrl })
    expect((await role.get()).token).toBe('RT')
    await role.get()
    expect(stsCalls).toBe(1)
  })

  it('uses the IAM Identity Center login, and asks for a new one once it has expired', async () => {
    await expect(aws('sso')).rejects.toThrow(/SSO login required/)
    fs.writeFileSync(ssoCache, JSON.stringify({ accessToken: 'sso-token', expiresAt: inAnHour() }))
    expect((await aws('sso')).accessKey).toBe('SA')
    fs.writeFileSync(
      ssoCache,
      JSON.stringify({ accessToken: 'sso-token', expiresAt: new Date(Date.now() - 1000).toISOString() }),
    )
    await expect(aws('sso')).rejects.toThrow(/expired/)
  })

  it('reports a missing profile and a loop of source profiles', async () => {
    await expect(aws('missing')).rejects.toThrow(/not found/)
    await expect(aws('loop')).rejects.toThrow(/loop/)
  })

  it('reads the environment, and says when it is empty', async () => {
    const env = { AWS_ACCESS_KEY_ID: 'EK', AWS_SECRET_ACCESS_KEY: 'ES', AWS_SESSION_TOKEN: 'ET' }
    expect((await aws('env', { env })).token).toBe('ET')
    await expect(aws('env')).rejects.toThrow(/environment/)
  })
})

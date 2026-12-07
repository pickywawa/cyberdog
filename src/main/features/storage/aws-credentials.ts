// AWS credentials from a named profile of ~/.aws/config and ~/.aws/credentials, or from the environment ("env"):
// static keys, credential_process, IAM Identity Center (SSO, after `aws sso login`) and role assumption (STS).
// Temporary credentials are cached and renewed shortly before they expire. Secrets are never written anywhere.
import { exec } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { blocks, readText, request, sha, text, val } from './http'
import { sign, type Credentials } from './s3'

const MARGIN = 5 * 60 * 1000

type Section = Record<string, string>
type Ini = Record<string, Section>
type Env = Record<string, string | undefined>

const isComment = (line: string) => !line || line.startsWith('#') || line.startsWith(';')

function keyValue(line: string): [string, string] | null {
  const kv = /^([^=]+?)\s*=\s*(.*)$/.exec(line)
  return kv ? [(kv[1] ?? '').toLowerCase(), kv[2] ?? ''] : null
}

export function parseIni(input: string): Ini {
  const out: Ini = Object.create(null)
  let current: Section | undefined
  for (const raw of input.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (isComment(line)) continue
    const section = /^\[(.+)\]$/.exec(line)?.[1]?.trim()
    if (section) current = out[section] ||= Object.create(null)
    const kv = section ? null : keyValue(line)
    if (current && kv) current[kv[0]] = kv[1]
  }
  return out
}

const read = (file: string): Ini => {
  try {
    return parseIni(fs.readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

interface Profiles {
  profiles: Ini
  sessions: Ini
}

function loadProfiles(home: string, env: Env): Profiles {
  const dir = path.join(home, '.aws')
  const config = read(env.AWS_CONFIG_FILE || path.join(dir, 'config'))
  const creds = read(env.AWS_SHARED_CREDENTIALS_FILE || path.join(dir, 'credentials'))
  const profiles: Ini = Object.create(null)
  const sessions: Ini = Object.create(null)
  for (const [k, v] of Object.entries(config)) {
    if (k === 'default') profiles.default = { ...v }
    else if (k.startsWith('profile ')) profiles[k.slice(8).trim()] = { ...v }
    else if (k.startsWith('sso-session ')) sessions[k.slice(12).trim()] = v
  }
  for (const [k, v] of Object.entries(creds)) profiles[k] = { ...profiles[k], ...v }
  return { profiles, sessions }
}

function fromEnv(env: Env): Credentials {
  if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) throw new Error('AWS environment variables are not set')
  return {
    accessKey: env.AWS_ACCESS_KEY_ID,
    secret: env.AWS_SECRET_ACCESS_KEY,
    token: env.AWS_SESSION_TOKEN || undefined,
  }
}

function processCredentials(out: string): Credentials {
  const j = JSON.parse(out) as Record<string, string | number | undefined>
  if (j.Version !== 1 || !j.AccessKeyId || !j.SecretAccessKey) throw new Error('invalid')
  return {
    ...{ accessKey: String(j.AccessKeyId), secret: String(j.SecretAccessKey) },
    ...{
      token: j.SessionToken as string | undefined,
      expires: j.Expiration ? Date.parse(String(j.Expiration)) : undefined,
    },
  }
}

function runProcess(command: string): Promise<Credentials> {
  return new Promise((resolve, reject) =>
    exec(command, { timeout: 30000, maxBuffer: 1e6, windowsHide: true }, (error, out) => {
      if (error) return reject(new Error('credential_process failed: ' + error.message.split('\n')[0]))
      try {
        resolve(processCredentials(out))
      } catch {
        reject(new Error('credential_process returned invalid JSON'))
      }
    }),
  )
}

/** the access token `aws sso login` left in its cache */
function ssoToken(home: string, key: string): string {
  const file = path.join(home, '.aws', 'sso', 'cache', crypto.createHash('sha1').update(key).digest('hex') + '.json')
  let cache: { accessToken?: string; expiresAt?: string }
  try {
    cache = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new Error('AWS SSO login required: run "aws sso login"')
  }
  if (!cache.accessToken || Date.parse(cache.expiresAt ?? '') < Date.now() + 60000)
    throw new Error('AWS SSO session expired: run "aws sso login"')
  return cache.accessToken
}

interface SsoProfile {
  startUrl: string
  region: string
  account: string
  role: string
  /** the key of the token cache: the sso-session, or the start URL */
  cacheKey: string
}

/** the sso-session section the profile names (none when it names none) */
function ssoSession(p: Section, sessions: Ini): Section {
  if (!p.sso_session) return {}
  const session = sessions[p.sso_session]
  if (!session) throw new Error(`AWS sso-session "${p.sso_session}" not found`)
  return session
}

function ssoProfile(p: Section, sessions: Ini): SsoProfile {
  const session = ssoSession(p, sessions)
  const startUrl = session.sso_start_url || p.sso_start_url
  const region = session.sso_region || p.sso_region
  const { sso_account_id: account, sso_role_name: role } = p
  if (!startUrl || !region || !account || !role) throw new Error('Incomplete AWS SSO profile')
  return { startUrl, region, account, role, cacheKey: p.sso_session || startUrl }
}

async function sso(p: Section, sessions: Ini, home: string, ssoUrl?: string): Promise<Credentials> {
  const { region, account, role, cacheKey } = ssoProfile(p, sessions)
  const token = ssoToken(home, cacheKey)
  const query = `role_name=${encodeURIComponent(role)}&account_id=${encodeURIComponent(account)}`
  const url = `${ssoUrl || `https://portal.sso.${region}.amazonaws.com`}/federation/credentials?${query}`
  const res = await request('GET', url, { 'x-amz-sso_bearer_token': token })
  const body = await readText(res)
  if (res.statusCode === 401) throw new Error('AWS SSO session rejected: run "aws sso login"')
  if (res.statusCode !== 200) throw new Error('AWS SSO error: HTTP ' + res.statusCode)
  const c = JSON.parse(body).roleCredentials
  return { accessKey: c.accessKeyId, secret: c.secretAccessKey, token: c.sessionToken, expires: c.expiration }
}

async function assumeRole(p: Section, source: Credentials, stsUrl?: string): Promise<Credentials> {
  if (p.mfa_serial) throw new Error('Profiles that require MFA are not supported')
  const region = p.region || 'us-east-1'
  const url = stsUrl || (region === 'us-east-1' ? 'https://sts.amazonaws.com/' : `https://sts.${region}.amazonaws.com/`)
  const body = new URLSearchParams({
    ...{ Action: 'AssumeRole', Version: '2011-06-15', RoleArn: p.role_arn ?? '' },
    RoleSessionName: p.role_session_name || 'cyberdog',
    ...(p.external_id ? { ExternalId: p.external_id } : {}),
  }).toString()
  const headers = sign({
    ...{ method: 'POST', url, headers: { 'content-type': 'application/x-www-form-urlencoded' } },
    ...{ payload: sha(body), region, service: 'sts', ...source },
  })
  headers['content-length'] = String(Buffer.byteLength(body))
  const res = await request('POST', url, headers, body)
  const xml = await readText(res)
  if (res.statusCode !== 200) throw new Error('AWS STS: ' + (val(xml, 'Message') || 'HTTP ' + res.statusCode))
  const c = blocks(xml, 'Credentials')[0] ?? ''
  return {
    ...{ accessKey: text(c, 'AccessKeyId'), secret: text(c, 'SecretAccessKey'), token: val(c, 'SessionToken') },
    expires: Date.parse(text(c, 'Expiration')),
  }
}

/** overrides for the tests */
export interface AwsOptions {
  home?: string
  env?: Env
  stsUrl?: string
  ssoUrl?: string
}

class AwsProfiles {
  private readonly cache = new Map<string, Credentials>()
  private readonly home: string
  private readonly env: Env

  constructor(private readonly opts: AwsOptions) {
    this.home = opts.home || os.homedir()
    this.env = opts.env || process.env
  }

  async resolve(name: string, seen: string[] = []): Promise<Credentials> {
    if (name === 'env') return fromEnv(this.env)
    if (seen.includes(name)) throw new Error('AWS profile loop: ' + [...seen, name].join(' > '))
    const hit = this.cache.get(name)
    if (hit && (!hit.expires || hit.expires - MARGIN > Date.now())) return hit
    const { profiles, sessions } = loadProfiles(this.home, this.env)
    const p = profiles[name || 'default']
    if (!p) throw new Error(`AWS profile "${name || 'default'}" not found`)
    const c = await this.credentialsOf(name, p, sessions, seen)
    this.cache.set(name, c)
    return c
  }

  private async credentialsOf(name: string, p: Section, sessions: Ini, seen: string[]): Promise<Credentials> {
    if (p.role_arn) return assumeRole(p, await this.sourceOf(name, p, seen), this.opts.stsUrl)
    if (p.sso_session || p.sso_start_url) return sso(p, sessions, this.home, this.opts.ssoUrl)
    if (p.credential_process) return runProcess(p.credential_process)
    if (p.aws_access_key_id && p.aws_secret_access_key)
      return {
        accessKey: p.aws_access_key_id,
        secret: p.aws_secret_access_key,
        token: p.aws_session_token || undefined,
      }
    throw new Error(`AWS profile "${name || 'default'}" has no credentials`)
  }

  /** the credentials a role is assumed with */
  private async sourceOf(name: string, p: Section, seen: string[]): Promise<Credentials> {
    if (p.source_profile) return this.resolve(p.source_profile, [...seen, name])
    if (p.credential_source === 'Environment') return fromEnv(this.env)
    throw new Error(`AWS profile "${name}" has no source_profile`)
  }
}

export function awsCredentials(profile: string, opts: AwsOptions = {}): { get(): Promise<Credentials> } {
  const profiles = new AwsProfiles(opts)
  return { get: () => profiles.resolve(profile) }
}

// The cloud account against a fake Supabase (auth and gateway): sign-up and sign-in behind an e-mail code, the
// session refresh, invitation links, credentials kept on this computer, the startup previews, sign-out and account
// deletion. The cases follow each other on one account.
import { afterAll, describe, expect, it } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createCloudAccount, parseInvite } from '../../../src/main/features/workspace/cloud/cloud-account'
import type { SecretStorage } from '../../../src/main/features/workspace/sealed-file'

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-account-'))
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }))
const file = (name: string) => path.join(directory, name)
const sessionFile = file('account-session.bin')

const safeStorage: SecretStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from('protected:' + s),
  decryptString: b => b.toString().replace(/^protected:/, ''),
}
const config = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'public-only' }
const email = 'member@example.test'
const password = 'correct horse battery'
const TOKEN = 'A'.repeat(43)
const link = 'cyberdog://invite/' + TOKEN
const server = { id: 'server-1', teamId: 'team-1', name: 'VM', host: 'host-1', port: 22, user: 'root' }
const jump = { ...server, id: 'jump-1', host: 'jump.test', user: 'jump' }
const asset = { id: 'action-1', teamId: 'team-1', kind: 'actions', name: 'Health', script: 'uptime' }

type Body = { action?: string; payload?: Record<string, unknown>; [key: string]: unknown }
const requests: Array<{ body: Body; authorization: string }> = []
const auths: Array<{ url: string; body: Body }> = []
const valid = new Set<string>()
const fake = {
  refreshes: 0,
  refreshFails: false,
  offline: false,
  denied: false,
  /** sign-up waits for the e-mail to be confirmed */
  confirm: false,
  mfaDone: false,
  /** e-mail codes sent at sign-in */
  sends: 0,
  /** the account was just confirmed: the gateway counts it as verified */
  fresh: false,
}

const reply = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const session = (n: number) => {
  valid.add('access-' + n)
  return { access_token: 'access-' + n, refresh_token: 'refresh-' + n, expires_in: 3600, user: { id: 'user-1', email } }
}

function auth(url: string, body: Body) {
  auths.push({ url, body })
  if (url.endsWith('grant_type=password') && body.email === 'unconfirmed@example.test')
    return reply({ error_code: 'email_not_confirmed' }, 400)
  if (url.endsWith('/verify'))
    return body.token === '654321' ? reply(session(++fake.refreshes)) : reply({ error_code: 'otp_expired' }, 403)
  if (url.endsWith('/resend') || url.endsWith('/logout')) return reply({})
  if (url.endsWith('grant_type=password'))
    return body.password === 'wrong-password'
      ? reply({ error_code: 'invalid_credentials' }, 400)
      : reply(session(++fake.refreshes))
  if (url.endsWith('/signup')) {
    if (body.email === 'taken@example.test') return reply({ error_code: 'user_already_exists' }, 422)
    return fake.confirm ? reply({ id: 'user-2', email: body.email }) : reply(session(++fake.refreshes))
  }
  if (url.endsWith('grant_type=refresh_token'))
    return fake.refreshFails ? reply({ error_code: 'refresh_token_not_found' }, 400) : reply(session(++fake.refreshes))
  throw new Error('unexpected auth route ' + url)
}

function mfa(body: Body) {
  if (fake.fresh) fake.mfaDone = true
  if (body.action === 'mfa_status') return reply({ value: { verified: fake.mfaDone } })
  if (body.action === 'mfa_send') {
    if (fake.mfaDone) return reply({ value: { verified: true } })
    fake.sends++
    return reply({ value: { verified: false, sent: true } })
  }
  if (body.payload?.code !== '123456') return reply({ error: 'otp_invalid' }, 403)
  fake.mfaDone = true
  return reply({ value: { verified: true } })
}

const ANSWERS: Record<string, (body: Body) => unknown> = {
  list: () => ({
    teams: [{ id: 'team-1', name: 'Team', role: 'owner' }],
    servers: [server, jump],
    assets: [asset],
    invitations: [],
  }),
  route_get: () => ({ target: { ...server }, bastion: { ...jump } }),
  server_get: body => ({ ...(body.payload?.id === jump.id ? jump : server) }),
  asset_get: () => asset,
  history_list: () => [{ id: 'revision-1', snapshot: { name: 'VM' } }],
  invite_link_create: () => ({ id: 'link-1', link, token: TOKEN }),
  invite_link_list: () => [{ id: 'link-1', usesLeft: 1 }],
}

function gateway(body: Body, authorization: string) {
  requests.push({ body, authorization })
  assert(!('email' in body) && !('userId' in body), 'identity is never client supplied')
  if (!valid.has(authorization.replace('Bearer ', ''))) return reply({ error: 'auth_required' }, 401)
  if (body.action?.startsWith('mfa_')) return mfa(body)
  if (!fake.mfaDone) return reply({ error: 'mfa_required' }, 403)
  if (fake.denied) return reply({ error: 'access_denied' }, 403)
  return reply({ value: ANSWERS[body.action ?? '']?.(body) ?? { email, userId: 'user-1' } })
}

const fetch = async (url: string, init: RequestInit) => {
  if (fake.offline) throw Error('offline')
  const opts = { headers: init.headers as Record<string, string> }
  const body = JSON.parse(String(init.body ?? '{}')) as Body
  if (url.includes('/auth/v1/')) {
    assert.equal(opts.headers.apikey, 'public-only')
    return auth(url, body)
  }
  assert(url.endsWith('/functions/v1/cyberdog-cloud'), 'only the gateway is called: ' + url)
  return gateway(body, opts.headers.Authorization ?? '')
}

const cloud = createCloudAccount({ config, fetch, safeStorage, directory })
const lastRequest = (action: string) => requests.findLast(r => r.body.action === action)

describe('sign-up', () => {
  it('starts signed out, and refuses an invalid e-mail, a weak password or wrong credentials', async () => {
    await cloud.init()
    expect(cloud.state().signedIn).toBe(false)
    await expect(cloud.signIn({ email: 'invalid', password })).rejects.toThrow(/invalid_email/)
    await expect(cloud.signIn({ email, password: 'short' })).rejects.toThrow(/weak_password/)
    await expect(cloud.signIn({ email, password: 'wrong-password' })).rejects.toThrow(/invalid_credentials/)
    await expect(cloud.signUp({ email: 'taken@example.test', password })).rejects.toThrow(/email_taken/)
    expect(cloud.state().signedIn).toBe(false)
  })

  it('never takes a session handed out at sign-up', async () => {
    await expect(cloud.signUp({ email: 'new@example.test', password })).rejects.toThrow(/unknown/)
    expect(cloud.state().signedIn).toBe(false)
    expect(fs.existsSync(sessionFile)).toBe(false)
  })

  it('waits for the e-mail code, refusing a wrong one', async () => {
    fake.confirm = true
    const signedUp = await cloud.signUp({ email: 'new@example.test', password })
    expect(signedUp.pending?.kind).toBe('signup')
    expect(signedUp.signedIn).toBe(false)
    await expect(cloud.verifyCode({ code: 'abc' })).rejects.toThrow(/otp_invalid/)
    await expect(cloud.verifyCode({ code: '000000' })).rejects.toThrow(/otp_invalid/)
    expect(cloud.state().signedIn).toBe(false)
    expect(fs.existsSync(sessionFile)).toBe(false)
  })

  it('sends the sign-up code again', async () => {
    await cloud.resendCode()
    const resent = auths.some(
      a => a.url.endsWith('/resend') && a.body.type === 'signup' && a.body.email === 'new@example.test',
    )
    expect(resent).toBe(true)
  })

  it('signs in right after the sign-up code, without a second code', async () => {
    fake.fresh = true
    await cloud.verifyCode({ code: '654321' })
    expect(cloud.state()).toMatchObject({ signedIn: true, pending: null })
    expect(fs.existsSync(sessionFile)).toBe(true)
    expect(fake.sends).toBe(0)
    expect(cloud.state().teams).toHaveLength(1)
    expect(auths.some(a => a.url.endsWith('/verify') && a.body.type === 'signup')).toBe(true)
    await cloud.signOut()
    Object.assign(fake, { mfaDone: false, fresh: false, confirm: false })
  })

  it('takes an account never confirmed back to the sign-up code, which can be cancelled', async () => {
    const unconfirmed = await cloud.signIn({ email: 'unconfirmed@example.test', password })
    expect(unconfirmed.pending?.kind).toBe('signup')
    expect(unconfirmed.signedIn).toBe(false)
    await cloud.cancelPending()
    expect(cloud.state().pending).toBeNull()
  })
})

describe('sign-in', () => {
  it('gives nothing for the password alone: the session waits in memory for the e-mail code', async () => {
    requests.length = 0
    fake.refreshes = 0
    const waiting = await cloud.signIn({ email, password })
    expect(waiting.pending?.kind).toBe('login')
    expect(waiting.signedIn).toBe(false)
    expect(waiting.teams).toHaveLength(0)
    expect(fake.sends).toBe(1)
    expect(fs.existsSync(sessionFile)).toBe(false)
    await expect(cloud.action('list', {})).rejects.toThrow(/unknown_action/)
    await expect(cloud.refresh()).rejects.toThrow(/mfa_required/)
    await expect(cloud.verifyCode({ code: '000000' })).rejects.toThrow(/otp_invalid/)
    expect(cloud.state().signedIn).toBe(false)
    expect(fs.existsSync(sessionFile)).toBe(false)
  })

  it('signs in with the code sent again', async () => {
    await cloud.resendCode()
    expect(fake.sends).toBe(2)
    await cloud.verifyCode({ code: '123456' })
    expect(cloud.state()).toMatchObject({ signedIn: true, email })
    expect(cloud.state().teams).toHaveLength(1)
  })

  it('keeps the tokens and the password out of the state and the gateway requests', () => {
    expect(JSON.stringify(cloud.state())).not.toContain('access-')
    expect(JSON.stringify(requests)).not.toContain(password)
    expect(requests.every(r => r.authorization === 'Bearer access-1')).toBe(true)
  })

  it('refreshes a token the server no longer accepts, once, and retries', async () => {
    valid.delete('access-1')
    const before = auths.length
    await cloud.refresh()
    expect(auths.slice(before).some(a => a.url.endsWith('grant_type=refresh_token'))).toBe(true)
    expect(cloud.state().signedIn).toBe(true)
  })
})

describe('signed in', () => {
  it('reads the token of an invitation link, and refuses anything else', () => {
    expect(parseInvite(link)).toBe(TOKEN)
    expect(parseInvite(TOKEN)).toBe(TOKEN)
    for (const bad of ['', 'cyberdog://invite/short', 'https://evil.test/' + TOKEN, 'A'.repeat(42) + '!'])
      expect(() => parseInvite(bad), bad).toThrow(/invitation_unavailable/)
  })

  it('creates a link without refreshing the catalog, and accepts one by its token only', async () => {
    const count = requests.length
    const created = (await cloud.action('invite_link_create', { teamId: 'team-1', uses: 3 })) as { link: string }
    expect(created.link).toBe(link)
    expect(requests).toHaveLength(count + 1)
    await cloud.action('invite_link_accept', { token: link })
    expect(requests.at(-1)?.body.action).toBe('list')
    expect(lastRequest('invite_link_accept')?.body.payload?.token).toBe(TOKEN)
    await expect(cloud.action('invite_link_accept', { token: 'nope' })).rejects.toThrow(/invitation_unavailable/)
  })

  it('refuses an unknown action, and reads assets and history', async () => {
    await expect(cloud.action('grant_everything', {})).rejects.toThrow(/unknown_action/)
    expect(await cloud.getAsset(asset.id)).toMatchObject({ script: 'uptime' })
    const history = (await cloud.action('history_list', { teamId: 'team-1' })) as Array<{ id: string }>
    expect(history[0]?.id).toBe('revision-1')
  })

  it('keeps the credentials of shared servers on this computer, for the server and its bastion', async () => {
    cloud.saveCredentials(server, { pass: 'local-password', key: '/local/private-key' })
    expect((await cloud.getServer(server.id))?.pass).toBe('local-password')
    cloud.saveCredentials(jump, { pass: 'jump-local-password' })
    const plan = await cloud.getRoute(server.id)
    expect(plan.target.pass).toBe('local-password')
    expect(plan.bastion?.pass).toBe('jump-local-password')
    expect(JSON.stringify(requests)).not.toContain('local-password')
    expect(JSON.stringify(requests)).not.toContain('/local/private-key')
  })

  it('never lets the credentials follow a changed destination', async () => {
    server.host = 'host-2'
    expect((await cloud.getServer(server.id))?.pass).toBeUndefined()
  })

  it('keeps the session through a denied action and a network failure', async () => {
    fake.denied = true
    await expect(cloud.refresh()).rejects.toThrow(/access_denied/)
    expect(cloud.state().signedIn).toBe(true)
    fake.denied = false
    fake.offline = true
    await expect(cloud.refresh()).rejects.toThrow(/network/)
    expect(cloud.state().signedIn).toBe(true)
    fake.offline = false
  })

  it('shows names only at startup, granting nothing before the server answers', async () => {
    let release = () => {}
    const gate = new Promise<void>(resolve => (release = resolve))
    const slow = createCloudAccount({
      config,
      fetch: async (url: string, init: RequestInit) => {
        await gate
        return fetch(url, init)
      },
      safeStorage,
      directory,
    })
    const initializing = slow.init()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(slow.previews()).toHaveLength(2)
    expect(Object.keys(slow.previews()[0] ?? {}).sort()).toEqual(['id', 'name', 'teamId'])
    expect(slow.state().servers).toHaveLength(0)
    const cached = safeStorage.decryptString(fs.readFileSync(file('cloud-server-names.bin')))
    expect(cached).not.toContain('host-1')
    expect(cached).not.toContain('local-password')
    release()
    await initializing
    expect(slow.previews()).toHaveLength(0)
  })
})

describe('end of the session', () => {
  it('signs out and forgets everything when the server rejects the refresh token', async () => {
    valid.clear()
    fake.refreshFails = true
    await expect(cloud.refresh()).rejects.toThrow(/auth_required/)
    expect(cloud.state().signedIn).toBe(false)
    expect(cloud.state().servers).toHaveLength(0)
    expect(fs.existsSync(sessionFile)).toBe(false)
    expect(fs.existsSync(file('cloud-server-names.bin'))).toBe(false)
    fake.refreshFails = false
  })

  it('logs out on the server at sign-out', async () => {
    await cloud.signIn({ email, password })
    const before = auths.length
    await cloud.signOut()
    expect(auths.slice(before).some(a => a.url.endsWith('/logout'))).toBe(true)
    expect(cloud.state().signedIn).toBe(false)
    expect(fs.existsSync(sessionFile)).toBe(false)
  })

  it('deletes the account in one confirmed call, then forgets the session and the synced credentials', async () => {
    await expect(cloud.deleteAccount()).rejects.toThrow(/auth_required/)
    await cloud.signIn({ email, password })
    expect(cloud.state().signedIn).toBe(true)
    fs.writeFileSync(file('team-credentials.bin'), safeStorage.encryptString('{}'))
    const before = requests.length
    await cloud.deleteAccount()
    expect(requests.slice(before).map(r => [r.body.action, r.body.payload])).toEqual([
      ['delete_account', { confirm: true }],
    ])
    expect(cloud.state().signedIn).toBe(false)
    expect(fs.existsSync(sessionFile)).toBe(false)
    expect(fs.existsSync(file('team-credentials.bin'))).toBe(false)
    await expect(cloud.action('list', {})).rejects.toThrow(/unknown_action/)
  })
})

describe('refusals', () => {
  it('without a keychain, nobody signs in', async () => {
    const insecure = createCloudAccount({
      config,
      fetch,
      safeStorage: { ...safeStorage, isEncryptionAvailable: () => false },
      directory,
    })
    await expect(insecure.signIn({ email, password })).rejects.toThrow(/secure_storage_unavailable/)
  })

  it('without a project configured, nobody signs in', async () => {
    const unconfigured = createCloudAccount({ config: {}, fetch, safeStorage, directory })
    await expect(unconfigured.signIn({ email, password })).rejects.toThrow(/unconfigured/)
    expect(unconfigured.state().configured).toBe(false)
  })
})

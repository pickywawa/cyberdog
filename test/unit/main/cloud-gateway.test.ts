// The cloud gateway (backend/functions/cloud-handler.js, the Supabase edge function) against a fake Supabase: the
// session it requires, the identity it derives, the actions it refuses, invitation links, credential encryption,
// the e-mail code and account deletion.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const load = () =>
  import(
    'data:text/javascript;base64,' +
      Buffer.from(
        fs.readFileSync(path.join(__dirname, '../../../backend/functions/cloud-handler.js'), 'utf8'),
      ).toString('base64')
  )
const env = (k: string) => ({ SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-only' })[k]
const sessionId = '44444444-4444-4444-8444-444444444444',
  b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'),
  token = b64({ alg: 'HS256' }) + '.' + b64({ session_id: sessionId }) + '.sig',
  authId = '11111111-1111-4111-8111-111111111111',
  email = 'member@example.test',
  identity = '22222222-2222-4222-8222-222222222222'
interface Options {
  confirmedAt?: string | null
  unverified?: boolean
  mfaDeny?: string
  ownerBlocks?: boolean
  adminFails?: boolean
  deny?: boolean | string
}
interface Call {
  url: string
  body: any
  headers: Record<string, string>
}
type Init = { body?: string; headers?: Record<string, string> }

function fixture(options: Options = {}) {
  const calls: Call[] = []
  const fetcher = async (url: string, opts: Init = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : undefined
    calls.push({ url, body, headers: opts.headers ?? {} })
    if (url.endsWith('/auth/v1/user'))
      return opts.headers?.Authorization === 'Bearer ' + token
        ? Response.json({
            id: authId,
            email,
            email_confirmed_at: options.confirmedAt === undefined ? '2020-01-01T00:00:00Z' : options.confirmedAt,
          })
        : Response.json({ error: 'bad_jwt' }, { status: 401 })
    if (url.endsWith('/rpc/cyberdog_mfa_is_verified')) return Response.json(options.unverified ? false : true)
    if (url.includes('/rpc/cyberdog_mfa_'))
      return options.mfaDeny ? Response.json({ message: options.mfaDeny }, { status: 400 }) : Response.json(null)
    if (url.endsWith('/auth/v1/otp')) return Response.json({})
    if (url.endsWith('/auth/v1/verify'))
      return body.token === '123456'
        ? Response.json({ access_token: 'tmp.tmp.tmp', user: { id: authId } })
        : Response.json({ error_code: 'otp_expired' }, { status: 403 })
    if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 })
    if (url.endsWith('/rpc/cyberdog_bind_auth')) return Response.json(identity)
    if (url.endsWith('/rpc/cyberdog_delete_account'))
      return options.ownerBlocks
        ? Response.json({ message: 'transfer_ownership_first' }, { status: 400 })
        : Response.json(null)
    if (url.includes('/auth/v1/admin/users/'))
      return options.adminFails ? Response.json({ msg: 'boom' }, { status: 500 }) : Response.json({})
    if (url.endsWith('/rpc/cyberdog_member_action'))
      return options.deny
        ? Response.json({ message: 'access_denied' }, { status: 400 })
        : Response.json({ teams: [], servers: [] })
    if (url.includes('/rpc/cyberdog_invite_link_'))
      return options.deny
        ? Response.json({ message: options.deny }, { status: 400 })
        : Response.json(
            url.endsWith('_create')
              ? { id: 'link-1', expiresAt: '2030-01-01T00:00:00Z', usesLeft: body.uses }
              : url.endsWith('_list')
                ? []
                : null,
          )
    throw Error('unexpected URL ' + url)
  }
  return { calls, fetcher, rpc: (name: string) => calls.filter(c => c.url.endsWith('/rpc/' + name)) }
}
const request = (body: unknown, bearer: string | null = 'Bearer ' + token) =>
  new Request('https://test.test', {
    method: 'POST',
    headers: bearer ? { authorization: bearer } : {},
    body: JSON.stringify(body),
  })
const sha = (text: string) => crypto.createHash('sha256').update(text).digest('hex')
test('requires a verified Supabase session; forged tokens, emails and user ids are useless', async () => {
  const { createCloudHandler } = await load()
  const forged: Array<[string | null, object]> = [
    [null, { action: 'list' }],
    ['Bearer not-a-jwt', { action: 'list' }],
    ['Bearer aaaa.bbbb.wrong', { action: 'list', userId: authId, email }],
  ]
  for (const [bearer, body] of forged) {
    const f = fixture(),
      r = await createCloudHandler({ env, fetcher: f.fetcher })(request(body, bearer))
    assert.equal(r.status, 401)
    assert.equal(f.calls.filter(c => c.url.includes('/rpc/')).length, 0)
  }
  assert.equal(
    (await createCloudHandler({ env, fetcher: fixture().fetcher })(new Request('https://t.test'))).status,
    405,
  )
})
test('derives the acting identity solely from the verified token', async () => {
  const { createCloudHandler } = await load(),
    f = fixture(),
    r = await createCloudHandler({ env, fetcher: f.fetcher })(
      request({
        action: 'list',
        userId: 'victim',
        email: 'victim@example.test',
        premium: true,
        identity_id: 'victim',
        payload: { userId: 'victim' },
      }),
    )
  assert.equal(r.status, 200)
  assert.deepEqual(f.rpc('cyberdog_bind_auth')[0].body, { auth_id: authId, email })
  const operation = f.rpc('cyberdog_member_action')[0].body
  assert.equal(operation.identity_id, identity)
  assert.equal(operation.action, 'list')
  assert(!JSON.stringify(f.calls.filter(c => c.url.includes('/rpc/'))).includes('victim@example.test'))
})
test('rejects unknown and privileged actions before any database call', async () => {
  const { createCloudHandler } = await load()
  for (const action of ['bind', 'grant', 'cyberdog_bind_auth', 'delete_user', undefined]) {
    const f = fixture(),
      r = await createCloudHandler({ env, fetcher: f.fetcher })(request({ action }))
    assert.equal(r.status, 400)
    assert.equal(f.calls.filter(c => c.url.includes('/rpc/')).length, 0)
  }
  const f = fixture(),
    r = await createCloudHandler({ env, fetcher: f.fetcher })(
      request({ action: 'list', payload: { _credentialEnvelope: { data: 'forged' } } }),
    )
  assert.equal(r.status, 400)
})
test('database denials are returned as access_denied without internals', async () => {
  const { createCloudHandler } = await load(),
    f = fixture({ deny: true }),
    r = await createCloudHandler({ env, fetcher: f.fetcher })(request({ action: 'details', payload: { teamId: 'x' } }))
  assert.equal(r.status, 403)
  assert.deepEqual(await r.json(), { error: 'access_denied' })
})
test('invitation links: 256-bit secret, only its hash is stored, shown once', async () => {
  const { createCloudHandler } = await load(),
    handle = (f: ReturnType<typeof fixture>) => createCloudHandler({ env, fetcher: f.fetcher }),
    team = '33333333-3333-4333-8333-333333333333'
  const f = fixture(),
    r = await handle(f)(request({ action: 'invite_link_create', payload: { teamId: team, uses: 3 } }))
  assert.equal(r.status, 200)
  const data = (await r.json()).value
  assert.match(data.token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(data.link, 'cyberdog://invite/' + data.token)
  const stored = f.rpc('cyberdog_invite_link_create')[0].body
  assert.equal(stored.hash, sha(data.token))
  assert.equal(stored.uid, identity)
  assert.equal(stored.uses, 3)
  assert(!JSON.stringify(stored).includes(data.token))
  const a = fixture(),
    accepted = await handle(a)(request({ action: 'invite_link_accept', payload: { token: data.token } }))
  assert.equal(accepted.status, 200)
  assert.equal(a.rpc('cyberdog_invite_link_accept')[0].body.hash, sha(data.token))
  for (const bad of ['short', 'A'.repeat(44), 'A'.repeat(42) + '!', undefined, 123]) {
    const b = fixture(),
      res = await handle(b)(request({ action: 'invite_link_accept', payload: { token: bad } }))
    assert.equal(res.status, 403)
    assert.equal(b.rpc('cyberdog_invite_link_accept').length, 0)
  }
  const bad = await handle(fixture())(request({ action: 'invite_link_create', payload: { teamId: 'not-a-uuid' } }))
  assert.equal(bad.status, 400)
  const gone = await handle(fixture({ deny: 'invitation_unavailable' }))(
    request({ action: 'invite_link_accept', payload: { token: data.token } }),
  )
  assert.equal(gone.status, 403)
  assert.deepEqual(await gone.json(), { error: 'invitation_unavailable' })
  const plain = await handle(fixture({ deny: 'admin_required' }))(
    request({ action: 'invite_link_create', payload: { teamId: team } }),
  )
  assert.deepEqual(await plain.json(), { error: 'admin_required' })
})
test('credential encryption binds ciphertext to a server and rejects tampering, wrong keys and unsafe payloads', async () => {
  const { encryptCredential, decryptCredential, validateCredential } = await load(),
    keyEnv = (k: string) => (k === 'CYBERDOG_CREDENTIALS_KEY' ? 'ab'.repeat(32) : env(k)),
    id = '00000000-0000-4000-8000-000000000001'
  const secretValue = { kind: 'password', password: 'database-secret' },
    cipher = await encryptCredential(secretValue, id, keyEnv)
  assert(!JSON.stringify(cipher).includes(secretValue.password))
  assert.deepEqual(await decryptCredential(cipher, id, keyEnv), secretValue)
  await assert.rejects(() => decryptCredential(cipher, 'other-server', keyEnv), /credential_sync_unavailable/)
  await assert.rejects(
    () =>
      decryptCredential({ ...cipher, data: (cipher.data[0] === 'A' ? 'B' : 'A') + cipher.data.slice(1) }, id, keyEnv),
    /credential_sync_unavailable/,
  )
  await assert.rejects(
    () => decryptCredential(cipher, id, (k: string) => (k === 'CYBERDOG_CREDENTIALS_KEY' ? 'cd'.repeat(32) : env(k))),
    /credential_sync_unavailable/,
  )
  await assert.rejects(() => encryptCredential(secretValue, id, env), /credential_sync_unavailable/)
  for (const value of [
    { kind: 'password', password: '' },
    { kind: 'password', password: 'x', other: 'hidden' },
    { kind: 'key', privateKey: 'not a key' },
    { kind: 'password', password: 'x'.repeat(5000) },
  ])
    assert.throws(() => validateCredential(value), /invalid_credential/)
})
test('gateway stores only ciphertext, reveals only after authorization and rejects injected envelopes', async () => {
  const { createCloudHandler, encryptCredential } = await load(),
    keyEnv = (k: string) => (k === 'CYBERDOG_CREDENTIALS_KEY' ? 'ab'.repeat(32) : env(k)),
    id = '00000000-0000-4000-8000-000000000001',
    f = fixture()
  let saved: any
  const handle = createCloudHandler({
    env: keyEnv,
    randomUUID: () => id,
    fetcher: async (url: string, opts: Init) => {
      if (url.endsWith('/rpc/cyberdog_member_action')) {
        const b = JSON.parse(opts.body ?? '{}')
        if (b.action === 'server_save') {
          saved = b
          return Response.json({ serverId: id })
        }
        if (b.action === 'server_get')
          return Response.json({
            id,
            authMode: 'password',
            credentialEnvelope: await encryptCredential({ kind: 'password', password: 'shared-password' }, id, keyEnv),
          })
      }
      return f.fetcher(url, opts)
    },
  })
  let r = await handle(
    request({
      action: 'server_save',
      payload: {
        teamId: 'team',
        name: 'Server',
        authMode: 'password',
        syncCredentials: true,
        credentials: { kind: 'password', password: 'shared-password' },
      },
    }),
  )
  assert.equal(r.status, 200)
  assert(saved.payload._credentialEnvelope)
  assert.equal(saved.payload._newServerId, id)
  assert(!JSON.stringify(saved).includes('shared-password'))
  assert(!('credentials' in saved.payload))
  r = await handle(request({ action: 'server_get', payload: { id, teamId: 'team' } }))
  const result = await r.json()
  assert.equal(result.value.syncedCredential.password, 'shared-password')
  assert(!('credentialEnvelope' in result.value))
  const denied = fixture({ deny: true })
  r = await createCloudHandler({ env: keyEnv, fetcher: denied.fetcher })(
    request({ action: 'server_get', payload: { id, teamId: 'other' } }),
  )
  assert.equal(r.status, 403)
  assert(!JSON.stringify(await r.json()).includes('shared-password'))
})

test('an unconfirmed mailbox or a session without the e-mail code gets no cloud access', async () => {
  const { createCloudHandler } = await load(),
    handle = (f: ReturnType<typeof fixture>) => createCloudHandler({ env, fetcher: f.fetcher })
  const unconfirmed = fixture({ confirmedAt: null }),
    a = await handle(unconfirmed)(request({ action: 'list' }))
  assert.equal(a.status, 401)
  assert.equal(unconfirmed.rpc('cyberdog_member_action').length, 0)
  for (const action of ['list', 'server_get', 'invite_link_list', 'invite_link_accept', 'details']) {
    const f = fixture({ unverified: true }),
      r = await handle(f)(
        request({ action, payload: { teamId: '33333333-3333-4333-8333-333333333333', token: 'A'.repeat(43) } }),
      )
    assert.equal(r.status, 403, action)
    assert.deepEqual(await r.json(), { error: 'mfa_required' })
    assert.equal(
      f.calls.filter(c => c.url.includes('/rpc/') && !/cyberdog_(bind_auth|mfa_is_verified)/.test(c.url)).length,
      0,
      action,
    )
  }
})
test('e-mail code: sent to the token owner only, checked by Supabase, session bound server side', async () => {
  const { createCloudHandler } = await load(),
    handle = (f: ReturnType<typeof fixture>) => createCloudHandler({ env, fetcher: f.fetcher })
  const send = fixture({ unverified: true }),
    sent = await handle(send)(request({ action: 'mfa_send', payload: { email: 'victim@example.test' } }))
  assert.equal(sent.status, 200)
  const otp = send.calls.find(c => c.url.endsWith('/auth/v1/otp'))
  assert.deepEqual(otp?.body, { email, create_user: false })
  assert.deepEqual(send.rpc('cyberdog_mfa_begin')[0].body, { sid: sessionId, uid: authId })
  const good = fixture({ unverified: true }),
    ok = await handle(good)(
      request({ action: 'mfa_verify', payload: { code: '123456', email: 'victim@example.test', sessionId: 'other' } }),
    )
  assert.equal(ok.status, 200)
  assert.equal(good.calls.find(c => c.url.endsWith('/auth/v1/verify'))?.body.email, email)
  assert(good.calls.some(c => c.url.includes('/auth/v1/logout') && c.headers.Authorization === 'Bearer tmp.tmp.tmp'))
  assert.deepEqual(good.rpc('cyberdog_mfa_complete')[0].body, { sid: sessionId, uid: authId })
  assert.equal(good.rpc('cyberdog_mfa_attempt').length, 1)
  const wrong = fixture({ unverified: true }),
    bad = await handle(wrong)(request({ action: 'mfa_verify', payload: { code: '000000' } }))
  assert.equal(bad.status, 403)
  assert.deepEqual(await bad.json(), { error: 'otp_invalid' })
  assert.equal(wrong.rpc('cyberdog_mfa_complete').length, 0)
  assert.equal(wrong.rpc('cyberdog_mfa_attempt').length, 1)
  for (const code of ['12345', '1234567', 'abcdef', undefined, 123456]) {
    const f = fixture({ unverified: true }),
      r = await handle(f)(request({ action: 'mfa_verify', payload: { code } }))
    assert.equal(r.status, 403)
    assert.equal(f.rpc('cyberdog_mfa_attempt').length, 0)
  }
  const spent = fixture({ unverified: true, mfaDeny: 'otp_expired' }),
    gone = await handle(spent)(request({ action: 'mfa_verify', payload: { code: '123456' } }))
  assert.deepEqual(await gone.json(), { error: 'otp_expired' })
  assert(!spent.calls.some(c => c.url.endsWith('/auth/v1/verify')))
  const throttled = fixture({ unverified: true, mfaDeny: 'rate_limited' }),
    slow = await handle(throttled)(request({ action: 'mfa_send' }))
  assert.deepEqual(await slow.json(), { error: 'rate_limited' })
  assert(!throttled.calls.some(c => c.url.endsWith('/auth/v1/otp')))
})
test('a fresh sign-up confirmation counts as the second factor; a missing session id is refused', async () => {
  const { createCloudHandler } = await load(),
    handle = (f: ReturnType<typeof fixture>) => createCloudHandler({ env, fetcher: f.fetcher })
  const f = fixture({ unverified: true, confirmedAt: new Date().toISOString() }),
    r = await handle(f)(request({ action: 'mfa_status' }))
  assert.deepEqual(await r.json(), { value: { verified: true } })
  assert.equal(f.rpc('cyberdog_mfa_complete').length, 1)
  const direct = fixture({ unverified: true, confirmedAt: new Date().toISOString() }),
    listed = await handle(direct)(request({ action: 'list' }))
  assert.equal(listed.status, 200)
  assert.equal(direct.rpc('cyberdog_mfa_complete').length, 1)
  const resent = fixture({ unverified: true, confirmedAt: new Date().toISOString() }),
    again = await handle(resent)(request({ action: 'mfa_send' }))
  assert.deepEqual(await again.json(), { value: { verified: true } })
  assert(!resent.calls.some(c => c.url.endsWith('/auth/v1/otp')))
  const old = fixture({ unverified: true }),
    s = await handle(old)(request({ action: 'mfa_status' }))
  assert.deepEqual(await s.json(), { value: { verified: false } })
  assert.equal(old.rpc('cyberdog_mfa_complete').length, 0)
})

test('deletes the account: confirmed request, verified session, database first then the Auth user', async () => {
  const { createCloudHandler } = await load()
  let f = fixture(),
    r = await createCloudHandler({ env, fetcher: f.fetcher })(request({ action: 'delete_account', payload: {} }))
  assert.equal(r.status, 400)
  assert.equal(f.rpc('cyberdog_delete_account').length, 0)
  f = fixture({ unverified: true, confirmedAt: '2020-01-01T00:00:00Z' })
  r = await createCloudHandler({ env, fetcher: f.fetcher })(
    request({ action: 'delete_account', payload: { confirm: true } }),
  )
  assert.equal((await r.json()).error, 'mfa_required')
  assert.equal(f.rpc('cyberdog_delete_account').length, 0)
  f = fixture()
  r = await createCloudHandler({ env, fetcher: f.fetcher })(
    request({ action: 'delete_account', payload: { confirm: true, userId: 'victim' } }),
  )
  assert.equal(r.status, 200)
  assert.deepEqual(f.rpc('cyberdog_delete_account')[0].body, { uid: identity })
  const admin = f.calls.find(c => c.url.includes('/auth/v1/admin/users/'))
  assert.equal(admin?.url, 'https://test.supabase.co/auth/v1/admin/users/' + authId)
  assert.equal(admin?.headers.Authorization, 'Bearer service-only')
  assert(f.calls.indexOf(admin!) > f.calls.indexOf(f.rpc('cyberdog_delete_account')[0]!))
  f = fixture({ ownerBlocks: true })
  r = await createCloudHandler({ env, fetcher: f.fetcher })(
    request({ action: 'delete_account', payload: { confirm: true } }),
  )
  assert.equal((await r.json()).error, 'transfer_ownership_first')
  assert(!f.calls.some(c => c.url.includes('/admin/users/')))
  f = fixture({ adminFails: true })
  r = await createCloudHandler({ env, fetcher: f.fetcher })(
    request({ action: 'delete_account', payload: { confirm: true } }),
  )
  assert.equal((await r.json()).error, 'network')
})

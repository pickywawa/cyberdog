// What the account's back-end may be asked, and the error codes the window may be told.

/** team actions the window may ask for */
export const ACTIONS = new Set([
  'create_team',
  'accept_invite',
  'details',
  'leave_team',
  'invite',
  'revoke_invite',
  'remove_member',
  'set_role',
  'set_server_permission',
  'transfer_owner',
  'rename_team',
  'delete_team',
  'server_delete',
  'asset_get',
  'asset_delete',
  'history_list',
  'history_restore',
  'invite_link_create',
  'invite_link_list',
  'invite_link_revoke',
  'invite_link_accept',
])

/** actions answered with their value (the others with the account's state, refreshed) */
export const VALUE_ACTIONS = new Set(['details', 'asset_get', 'history_list', 'invite_link_create', 'invite_link_list'])

/** codes passed on as they are; anything else reads as a network error */
export const ERRORS = new Set([
  'bastion.invalid_route',
  'bastion.missing',
  'bastion.scope',
  'bastion.chain',
  'bastion.in_use',
  'bastion.route_unsupported',
  'unconfigured',
  'access_denied',
  'auth_required',
  'admin_required',
  'owner_required',
  'server_write_required',
  'invalid_permission',
  'invalid_name',
  'invalid_recipient',
  'already_member',
  'invalid_role',
  'invalid_server',
  'invalid_server_options',
  'invalid_credential',
  'credential_sync_unavailable',
  'invalid_asset',
  'invalid_group',
  'group_in_use',
  'secrets_forbidden',
  'invitation_unavailable',
  'invalid_invite_link',
  'transfer_ownership_first',
  'team_limit',
  'invite_limit',
  'network',
  'rate_limited',
  'mfa_required',
  'otp_invalid',
  'otp_expired',
])

const SESSION_GONE = [
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_not_found',
  'session_expired',
  'bad_jwt',
]

/** the authentication service's codes that keep their meaning */
const AUTH_CODES: [RegExp, string][] = [
  [/^(invalid_credentials|invalid_grant)$/, 'invalid_credentials'],
  [/^(user_already_exists|email_exists)$/, 'email_taken'],
  [/^weak_password$/, 'weak_password'],
  [/^email_not_confirmed$/, 'email_not_confirmed'],
  [/otp_expired|otp_invalid/, 'otp_invalid'],
  [/^(signup_disabled|email_provider_disabled)$/, 'signup_disabled'],
  [/email_address_invalid|validation_failed/, 'invalid_email'],
]

/** An error of the authentication service, as the window is told it. */
export function authError(status: number, data: Record<string, unknown>): string {
  const code = String(data.error_code || data.code || data.error || '')
  if (status === 429 || /rate_limit/.test(code)) return 'rate_limited'
  if (status >= 500) return 'network'
  const known = AUTH_CODES.find(([re]) => re.test(code))
  if (known) return known[1]
  if (SESSION_GONE.includes(code) || status === 401) return 'auth_required'
  return 'unknown'
}

const INVITE_RE = /^[A-Za-z0-9_-]{43}$/

/** the token of an invitation link (cyberdog://invite/<token>) or of the token alone */
export function parseInvite(value: unknown): string {
  const text = String(value || '').trim()
  const token = text.startsWith('cyberdog://')
    ? text.replace(/^cyberdog:\/\/invite\//, '').replace(/[/?#].*$/, '')
    : text
  if (!INVITE_RE.test(token)) throw new Error('invitation_unavailable')
  return token
}

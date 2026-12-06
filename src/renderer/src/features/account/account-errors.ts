// The errors of the Cyberdog cloud (sign-in, teams, invitations), as the user reads them.

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const SIGN_IN_ERRORS = new Set([
  'invalid_credentials',
  'email_taken',
  'weak_password',
  'invalid_email',
  'email_not_confirmed',
  'signup_disabled',
  'network',
  'rate_limited',
  'secure_storage_unavailable',
  'unconfigured',
  'otp_invalid',
  'otp_expired',
  'mfa_required',
  'password_mismatch',
])

const TEAM_ERRORS: Record<string, string> = {
  network: 'account.network',
  secure_storage_unavailable: 'account.secure',
  rate_limited: 'account.rate',
  invitation_unavailable: 'team.invite_unavailable',
  already_member: 'team.already_member',
  invite_limit: 'team.invite_limit',
  transfer_ownership_first: 'account.err.delete_owner',
}

const DENIED = new Set(['auth_required', 'access_denied', 'admin_required', 'owner_required', 'server_write_required'])

/** the i18n key of a failed sign-in, sign-up or code check */
export function signInErrorKey(error: unknown): string {
  const message = messageOf(error)
  return SIGN_IN_ERRORS.has(message) ? 'account.err.' + message : 'account.err.unknown'
}

/** the i18n key of a failed team action (or account deletion) */
export function teamErrorKey(error: unknown): string {
  const message = messageOf(error)
  return TEAM_ERRORS[message] ?? (DENIED.has(message) ? 'account.denied' : 'account.error')
}

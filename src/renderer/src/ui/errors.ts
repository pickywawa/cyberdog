// Error messages of ssh2, Node and the main process, as the user reads them.
import { t } from '../i18n'

const TRANSLATED_PREFIXES = ['vault.', 'bastion.', 'tunnel.', 'lterm.']
const DENIED = ['server_write_required', 'access_denied', 'owner_required', 'auth_required']
const SHARED = ['group_in_use', 'invalid_group', 'invalid_asset', 'script_changed']

/** Network and SSH failures, recognized by their message. */
const PATTERNS: Array<[RegExp, string]> = [
  [/EADDRINUSE/, 'tunnel.port_in_use'],
  [/KEY_PASSPHRASE_REQUIRED/, 'keys.unlock'],
  [/authentication methods failed|authentication failure/i, 'err.auth'],
  [/ECONNREFUSED/, 'err.refused'],
  [/ETIMEDOUT|timed out/i, 'err.timeout'],
  [/ENOTFOUND|EAI_AGAIN/, 'err.notfound'],
  [/EHOSTUNREACH|ENETUNREACH/, 'err.unreachable'],
  [/permission denied/i, 'err.denied'],
]

export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (TRANSLATED_PREFIXES.some(prefix => message.startsWith(prefix)) || message === 'imp.route_conflict')
    return t(message)
  if (DENIED.includes(message)) return t('err.denied')
  if (SHARED.includes(message)) return t('shared.' + message)
  const known = PATTERNS.find(([pattern]) => pattern.test(message))
  return known ? t(known[1]) : message
}

// The TLS certificates of each server tab: a scan of the usual folders (or one chosen) every minute while shown,
// the alert threshold (kept on this computer), and the renewal of a Certbot certificate. An alert is toasted once
// per certificate, threshold and level, and shown in the health panel.
import type { Certificate, CertificateScan } from '@shared/ops/types'
import { markRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import type { Alert, Level } from '../dashboard/health'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'

export const THRESHOLDS = [7, 14, 30, 60, 90]
const DAYS_KEY = 'cyberdog.cert.days'

export interface CertificateState {
  data: CertificateScan | null
  directory: string
  /** alert this many days before the end */
  days: number
  sudo: boolean
  busy: boolean
  renewing: boolean
  error: string | null
  /** the output of the last renewal */
  output: string
  notified: Set<string>
}

function savedDays(): number {
  const days = Number(localStorage.getItem(DAYS_KEY))
  return THRESHOLDS.includes(days) ? days : 30
}

export const certificatesOf = perSession<CertificateState>(() => ({
  data: null,
  directory: '',
  days: savedDays(),
  sudo: false,
  busy: false,
  renewing: false,
  error: null,
  output: '',
  notified: new Set(),
}))

export interface CertificateStatus {
  days: number
  level: Level
  expired: boolean
  notYetValid: boolean
}

export function certificateStatus(cert: Certificate, days: number, now = Date.now()): CertificateStatus {
  const remaining = Math.ceil((cert.validTo - now) / 86400000)
  const expired = cert.validTo <= now
  const notYetValid = cert.validFrom > now
  let level: Level = 'ok'
  if (expired) level = 'crit'
  else if (notYetValid || remaining <= days) level = 'warn'
  return { days: remaining, level, expired, notYetValid }
}

export const certificateName = (cert: Certificate): string =>
  /(?:^|\n)CN=([^\n]+)/.exec(cert.subject)?.[1] || cert.domains || cert.subject

export function certificateAlert(cert: Certificate, status: CertificateStatus): string {
  let key = 'cert.expires'
  if (status.expired) key = 'cert.expired'
  else if (status.notYetValid) key = 'cert.not_valid'
  return t(key, { name: certificateName(cert), days: status.days })
}

/** the alerts of the last scan, for the health panel */
export function certificateAlerts(session: ServerSession): Alert[] {
  const state = certificatesOf(session)
  return (state.data?.certificates ?? []).flatMap(cert => {
    const status = certificateStatus(cert, state.days)
    return status.level === 'ok' ? [] : [{ level: status.level, text: certificateAlert(cert, status) }]
  })
}

function notifyNewAlerts(session: ServerSession, state: CertificateState): void {
  const alerts = (state.data?.certificates ?? []).filter(cert => certificateStatus(cert, state.days).level !== 'ok')
  const keyOf = (cert: Certificate) => `${cert.fingerprint}:${state.days}:${certificateStatus(cert, state.days).level}`
  if (alerts.some(cert => !state.notified.has(keyOf(cert))))
    toast(t('cert.alert_count', { n: alerts.length, server: session.server.name }), true, 7000)
  alerts.forEach(cert => state.notified.add(keyOf(cert)))
}

export async function scanCertificates(session: ServerSession): Promise<void> {
  const state = certificatesOf(session)
  if (state.busy || state.renewing) return
  state.busy = true
  try {
    const options = { directory: state.directory, sudo: state.sudo }
    state.data = markRaw(await api.invoke('cert:scan', await connectionId(session.connection), options))
    state.error = null
    notifyNewAlerts(session, state)
  } catch (error) {
    state.error = errorText(error)
  } finally {
    state.busy = false
  }
}

export function setCertificateOptions(
  session: ServerSession,
  options: Partial<Pick<CertificateState, 'directory' | 'days' | 'sudo'>>,
): void {
  Object.assign(certificatesOf(session), options)
  if (options.days) localStorage.setItem(DAYS_KEY, String(options.days))
}

export async function renewCertificate(session: ServerSession, cert: Certificate): Promise<void> {
  const state = certificatesOf(session)
  const message = t('cert.confirm', { name: cert.certName, server: session.server.name })
  if (state.renewing || !(await confirmChoice(t('cert.renew'), message, t('cert.renew'), t('btn.cancel')))) return
  state.renewing = true
  state.output = ''
  try {
    const result = await api.invoke('cert:renew', await connectionId(session.connection), cert.fingerprint, state.sudo)
    state.output = result.out || t('cert.command_done')
  } catch (error) {
    state.output = errorText(error)
    toast(state.output, true)
  } finally {
    state.renewing = false
  }
  await scanCertificates(session)
}

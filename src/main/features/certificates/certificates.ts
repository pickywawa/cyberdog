// The TLS certificates of a server: the script that finds them (with OpenSSL), its output read as certificates, how
// close each is to expiry, and the Certbot renewal of one.
import { X509Certificate } from 'node:crypto'
import type { Certificate, CertificateScan } from '@shared/ops/types'

export const ROOTS = [
  '/etc/letsencrypt/live',
  '/etc/nginx',
  '/etc/apache2',
  '/etc/pki/tls/certs',
  '/usr/local/etc/nginx',
]
const LIMIT = '@@LIMIT'

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

function checkDirectory(custom: unknown): asserts custom is string {
  const valid = typeof custom === 'string' && custom.length <= 4096
  if (!valid || (custom && (!custom.startsWith('/') || /[\0\r\n]/.test(custom))))
    throw new Error('Invalid certificate directory')
}

/** prints CERTBOT:0|1, then each certificate file and its DER (base64), separated by NUL; 300 files at most */
export function scanScript(custom: unknown = ''): string {
  checkDirectory(custom)
  const roots = custom ? [custom] : ROOTS
  return `
command -v openssl >/dev/null || { echo 'OpenSSL is required'; exit 1; }
PATH="$PATH:/snap/bin"
if command -v certbot >/dev/null; then printf 'CERTBOT:1\\0'; else printf 'CERTBOT:0\\0'; fi
for root in ${roots.map(quote).join(' ')}; do
 [ -d "$root" ] || continue
 find -L "$root" -maxdepth 5 -type f \\( -name '*.pem' -o -name '*.crt' -o -name '*.cer' \\) 2>/dev/null
done | head -n 301 | (n=0; while IFS= read -r file; do
 if [ "$n" -ge 300 ]; then printf '%s\\0%s\\0' '${LIMIT}' '300'; break; fi
 n=$((n + 1))
 der=$(openssl x509 -in "$file" -outform DER 2>/dev/null | openssl base64 -A)
 if [ -z "$der" ]; then der=$(openssl x509 -inform DER -in "$file" -outform DER 2>/dev/null | openssl base64 -A); fi
 [ -n "$der" ] || continue
 printf '%s\\0%s\\0' "$file" "$der"
done)
exit 0
`
}

function certificateOf(x509: X509Certificate): Certificate {
  return {
    ...{ fingerprint: x509.fingerprint256, subject: x509.subject, isCA: x509.ca, issuer: x509.issuer },
    domains: x509.subjectAltName || '',
    validFrom: new Date(x509.validFrom).getTime(),
    validTo: new Date(x509.validTo).getTime(),
    paths: [],
  }
}

/** a certificate file found: the same certificate in several files is listed once, with all its paths */
function addFile(certificates: Map<string, Certificate>, file: string, der: string): void {
  try {
    const x509 = new X509Certificate(Buffer.from(der, 'base64'))
    let found = certificates.get(x509.fingerprint256)
    if (!found) certificates.set(x509.fingerprint256, (found = certificateOf(x509)))
    found.paths.push(file)
    found.certName ||= file.match(/^\/etc\/letsencrypt\/live\/([A-Za-z0-9_.-]+)\/(?:cert|fullchain)\.pem$/)?.[1]
  } catch {
    // a disappearing or malformed file must not hide the other certificates
  }
}

/** the output of scanScript */
export function parseScan(output: string): CertificateScan {
  const [meta = '', ...fields] = output.split('\0')
  if (!/^CERTBOT:[01]$/.test(meta)) throw new Error('Invalid certificate scan response')
  const certificates = new Map<string, Certificate>()
  let truncated = false
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [file, der] = [fields[i], fields[i + 1]]
    if (file === LIMIT) truncated = true
    else if (file && der) addFile(certificates, file, der)
  }
  return { certbot: meta === 'CERTBOT:1', truncated, certificates: [...certificates.values()], scannedAt: Date.now() }
}

export interface CertificateStatus {
  days: number
  level: 'ok' | 'warn' | 'crit'
  expired: boolean
  notYetValid: boolean
}

/** expired: crit; not yet valid or expiring within `days`: warn */
export function status(
  cert: Pick<Certificate, 'validFrom' | 'validTo'>,
  days = 30,
  now = Date.now(),
): CertificateStatus {
  const remaining = Math.ceil((cert.validTo - now) / 86400000)
  const expired = cert.validTo <= now
  const notYetValid = cert.validFrom > now
  let level: CertificateStatus['level'] = notYetValid || remaining <= days ? 'warn' : 'ok'
  if (expired) level = 'crit'
  return { days: remaining, level, expired, notYetValid }
}

export function renewScript(name: unknown): string {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,250}$/.test(name))
    throw new Error('Invalid Certbot certificate name')
  return `PATH="$PATH:/snap/bin"; export PATH; certbot renew --cert-name ${quote(name)} --non-interactive`
}

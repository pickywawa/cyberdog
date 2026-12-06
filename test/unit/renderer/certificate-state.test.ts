import type { Certificate } from '@shared/ops/types'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/renderer/src/services/api', () => ({ api: {} }))

const { certificateName, certificateStatus } =
  await import('../../../src/renderer/src/features/certificates/certificate-state')

const DAY = 86400000
const NOW = Date.UTC(2026, 5, 1)

const cert = (validFrom: number, validTo: number, extra: Partial<Certificate> = {}): Certificate => ({
  fingerprint: 'AA',
  subject: 'O=Example\nCN=example.com',
  issuer: "Let's Encrypt",
  isCA: false,
  domains: 'DNS:example.com',
  validFrom,
  validTo,
  paths: ['/etc/ssl/example.pem'],
  ...extra,
})

describe('certificate status', () => {
  it('is ok far from the end', () => {
    expect(certificateStatus(cert(NOW - DAY, NOW + 60 * DAY), 30, NOW)).toEqual({
      days: 60,
      level: 'ok',
      expired: false,
      notYetValid: false,
    })
  })

  it('warns within the threshold or before the start', () => {
    expect(certificateStatus(cert(NOW - DAY, NOW + 10 * DAY), 30, NOW).level).toBe('warn')
    expect(certificateStatus(cert(NOW + DAY, NOW + 90 * DAY), 30, NOW)).toMatchObject({
      level: 'warn',
      notYetValid: true,
    })
  })

  it('is critical once expired', () => {
    expect(certificateStatus(cert(NOW - 90 * DAY, NOW - DAY), 30, NOW)).toMatchObject({
      level: 'crit',
      expired: true,
    })
  })

  it('names the certificate by its common name, else its domains', () => {
    expect(certificateName(cert(0, 0))).toBe('example.com')
    expect(certificateName(cert(0, 0, { subject: 'O=Example' }))).toBe('DNS:example.com')
    expect(certificateName(cert(0, 0, { subject: 'O=Example', domains: '' }))).toBe('O=Example')
  })
})

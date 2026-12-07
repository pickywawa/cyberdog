// The system updates of a server: what apt, dnf/yum and apk list, which ones fix security issues, and whether a
// reboot is needed.
import { describe, expect, it } from 'vitest'
import { parsePackages, UPGRADE_SCRIPTS } from '../../../src/main/features/health/packages'

describe('parsePackages', () => {
  it('counts the apt updates, those of a -security suite as security', () => {
    const report = parsePackages(
      [
        'MGR=apt',
        'APT=openssl jammy-updates,jammy-security 3.0.2-0ubuntu1.15',
        'APT=curl bookworm-security 7.88.1-10+deb12u5',
        'APT=vim jammy-updates 2:8.2.3995-1ubuntu2.17',
        'REBOOT=1',
      ].join('\n'),
      42,
    )
    expect(report).toMatchObject({ manager: 'apt', count: 3, security: 2, reboot: true, ts: 42 })
    expect(report.updates[0]).toEqual({ name: 'openssl', version: '3.0.2-0ubuntu1.15', security: true })
  })

  it('marks the dnf updates named by a security advisory', () => {
    const report = parsePackages(
      [
        'MGR=dnf',
        'RPM=openssl-libs.x86_64 1:3.0.7-25.el9',
        'RPM=bash.x86_64 5.1.8-9.el9',
        'RPM=tzdata.noarch 2024a-1.el9',
        'SEC=openssl-libs-1:3.0.7-25.el9.x86_64',
        'SEC=openssl-libs-1:3.0.7-25.el9.x86_64',
      ].join('\n'),
    )
    expect(report).toMatchObject({ manager: 'dnf', count: 3, security: 1, reboot: false })
    expect(report.updates.find(update => update.security)?.name).toBe('openssl-libs.x86_64')
  })

  it('lists the apk updates without a security count (apk does not publish one)', () => {
    const report = parsePackages('MGR=apk\nAPK=busybox-1.36.1-r20\nAPK=musl-utils-1.2.4-r3\n')
    expect(report).toMatchObject({ manager: 'apk', count: 2, security: null })
    expect(report.updates[1]).toEqual({ name: 'musl-utils', version: '1.2.4-r3', security: false })
  })

  it('says when no package manager is known, and ignores unknown names', () => {
    expect(parsePackages('MGR=pacman\nREBOOT=1')).toMatchObject({ manager: null, count: 0, reboot: true })
  })

  it('installs without questions, keeping the configuration files changed by hand', () => {
    expect(UPGRADE_SCRIPTS.apt).toContain('--force-confold')
    expect(UPGRADE_SCRIPTS.apt).toContain('DEBIAN_FRONTEND=noninteractive')
    expect(UPGRADE_SCRIPTS.dnf).toBe('dnf -y upgrade')
  })
})

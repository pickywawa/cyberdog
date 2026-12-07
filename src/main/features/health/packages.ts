// The updates of the system packages (apt, dnf or yum, apk): the script that lists them, its parser, and the commands
// that install them. No Electron here: testable alone.
import type { PackageManager, PackageUpdate, PackageUpdates } from '@shared/ops/types'

export const PACKAGE_MANAGERS: readonly PackageManager[] = ['apt', 'dnf', 'yum', 'apk']

/** at most this many packages are listed (the count stays exact) */
const MAX_LISTED = 2000

/** the architectures ending the packages of an advisory (dnf / yum) */
const RPM_ARCH = /\.(x86_64|aarch64|noarch|i686|ppc64le|s390x|armv7hl)$/

/**
 * Lists the updates without root: apt reads the package lists of its last `apt update`, dnf and yum refresh their
 * metadata in the user's cache, apk reads its index. A reboot is needed when Debian/Ubuntu says so, when
 * needs-restarting says so (RHEL family), or when the running kernel's modules are gone (a new kernel replaced it).
 */
export const PACKAGES_SCRIPT = `
if command -v apt-get >/dev/null 2>&1; then
  echo MGR=apt
  LC_ALL=C apt list --upgradable 2>/dev/null | awk -F'[/ ]' 'NF>=3 && $2 != "" {print "APT=" $1 " " $2 " " $3}'
elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
  Y=yum; command -v dnf >/dev/null 2>&1 && Y=dnf
  echo MGR=$Y
  $Y -q check-update 2>/dev/null | awk '/^Obsoleting/ {exit} NF==3 && $1 ~ /[.]/ {print "RPM=" $1 " " $2}'
  $Y -q updateinfo list --security 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i ~ /[.](x86_64|aarch64|noarch|i686|ppc64le|s390x|armv7hl)$/) print "SEC=" $i}'
elif command -v apk >/dev/null 2>&1; then
  echo MGR=apk
  apk list -u 2>/dev/null | awk 'NF {print "APK=" $1}'
fi
[ -f /var/run/reboot-required ] && echo REBOOT=1
if [ -n "$(ls /lib/modules 2>/dev/null)" ] && [ ! -d "/lib/modules/$(uname -r)" ]; then echo REBOOT=1; fi
if command -v needs-restarting >/dev/null 2>&1; then needs-restarting -r >/dev/null 2>&1; [ $? = 1 ] && echo REBOOT=1; fi
true
`

/** name-version-release -> [name, version-release] (apk and rpm names) */
function splitNameVersion(full: string): [string, string] {
  const parts = full.split('-')
  if (parts.length < 3) return [full, '']
  return [parts.slice(0, -2).join('-'), parts.slice(-2).join('-')]
}

/** an advisory's package (name-[epoch:]version-release.arch) -> name.arch, as check-update names it */
function rpmKey(nevra: string): string {
  const arch = RPM_ARCH.exec(nevra)?.[0] ?? ''
  return splitNameVersion(nevra.slice(0, nevra.length - arch.length))[0] + arch
}

interface Parsed {
  manager: PackageManager | null
  updates: PackageUpdate[]
  /** name.arch of the rpm packages with a security advisory */
  advisories: Set<string>
  reboot: boolean
}

type Reader = (parsed: Parsed, value: string) => void

const READERS: Record<string, Reader> = {
  MGR: (p, v) => (p.manager = PACKAGE_MANAGERS.includes(v as PackageManager) ? (v as PackageManager) : null),
  APT: (p, v) => {
    const [name = '', suites = '', version = ''] = v.split(' ')
    // jammy-security, bookworm-security, …
    p.updates.push({ name, version, security: /-security\b/.test(suites) })
  },
  RPM: (p, v) => {
    const [name = '', version = ''] = v.split(' ')
    p.updates.push({ name, version, security: false })
  },
  SEC: (p, v) => void p.advisories.add(rpmKey(v)),
  APK: (p, v) => {
    const [name, version] = splitNameVersion(v)
    p.updates.push({ name, version, security: false })
  },
  REBOOT: p => (p.reboot = true),
}

export function parsePackages(out: string, ts = Date.now()): PackageUpdates {
  const parsed: Parsed = { manager: null, updates: [], advisories: new Set(), reboot: false }
  for (const line of out.split('\n')) {
    const i = line.indexOf('=')
    const key = line.slice(0, i)
    if (i > 0 && Object.hasOwn(READERS, key)) READERS[key]?.(parsed, line.slice(i + 1).trim())
  }
  const seen = new Set<string>()
  const updates = parsed.updates.filter(update => update.name && !seen.has(update.name) && seen.add(update.name))
  if (parsed.manager === 'dnf' || parsed.manager === 'yum')
    for (const update of updates) update.security = parsed.advisories.has(update.name)
  return {
    manager: parsed.manager,
    count: updates.length,
    // apk publishes no security advisories
    security: parsed.manager === 'apk' ? null : updates.filter(update => update.security).length,
    updates: updates.slice(0, MAX_LISTED),
    reboot: parsed.reboot,
    ts,
  }
}

const APT_UPGRADE =
  'export DEBIAN_FRONTEND=noninteractive; apt-get update -q && apt-get -y -q --with-new-pkgs ' +
  '-o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold upgrade'

/** installs every update (as root, without questions; the configuration files changed by hand are kept) */
export const UPGRADE_SCRIPTS: Record<PackageManager, string> = {
  apt: APT_UPGRADE,
  dnf: 'dnf -y upgrade',
  yum: 'yum -y update',
  apk: 'apk update && apk upgrade',
}

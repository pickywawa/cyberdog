// The script run on the server (through `sh -s`) to measure its health, the list of its services, and the parsers
// of their output. No Electron here: testable alone.
import type { ServiceUnit } from '@shared/ops/types'

/** PROC can be overridden by the tests (a fake /proc) */
export const HEALTH_SCRIPT = `
P=\${PROC:-/proc}
echo "HOST=$(hostname 2>/dev/null)"
echo "KERNEL=$(uname -sr 2>/dev/null)"
echo "OS=$(. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME")"
echo "UPTIME=$(cut -d. -f1 $P/uptime 2>/dev/null)"
echo "LOAD=$(cut -d' ' -f1-3 $P/loadavg 2>/dev/null)"
echo "CORES=$(grep -c '^processor' $P/cpuinfo 2>/dev/null)"
read -r _ u1 n1 s1 i1 w1 q1 sq1 _ < $P/stat
sleep 0.5 2>/dev/null || sleep 1
read -r _ u2 n2 s2 i2 w2 q2 sq2 _ < $P/stat
D=$(( (u2+n2+s2+i2+w2+q2+sq2) - (u1+n1+s1+i1+w1+q1+sq1) ))
I=$(( (i2+w2) - (i1+w1) ))
if [ "$D" -gt 0 ]; then echo "CPU=$(( 100 * (D - I) / D ))"; fi
awk '/^MemTotal/{t=$2} /^MemAvailable/{a=$2} /^MemFree/{f=$2} /^Buffers/{b=$2} /^Cached/{c=$2} /^SwapTotal/{st=$2} /^SwapFree/{sf=$2} END{if(a=="")a=f+b+c; print "MEM=" t "|" a "|" st "|" sf}' $P/meminfo 2>/dev/null
df -P -k 2>/dev/null | awk 'NR>1 {m=$6; for(i=7;i<=NF;i++) m=m " " $i; print "DISK=" $1 "|" $2 "|" $3 "|" $4 "|" $5 "|" m}'
`

export interface Disk {
  fs: string
  size: number
  used: number
  avail: number
  pct: number
  mount: string
}

export interface Health {
  hostname?: string
  kernel?: string
  os?: string
  uptime?: number
  load?: number[]
  cores?: number
  cpu?: number
  mem?: { total: number; used: number; swapTotal: number; swapUsed: number }
  disks: Disk[]
}

type Reader = (health: Health, value: string) => void

function readMemory(health: Health, value: string): void {
  const [total = 0, avail = 0, swapTotal = 0, swapFree = 0] = value.split('|').map(x => (Number(x) || 0) * 1024)
  if (total) health.mem = { total, used: total - avail, swapTotal, swapUsed: swapTotal - swapFree }
}

/** the files Docker mounts into a container: they name the host's disk, not a volume */
const CONTAINER_FILES = new Set(['/etc/hosts', '/etc/hostname', '/etc/resolv.conf'])

/** only real volumes (/dev/…, NFS host:/path) and a container's root, not tmpfs, devtmpfs or other overlays */
function isVolume(fs: string, mount: string): boolean {
  if (CONTAINER_FILES.has(mount)) return false
  return /^\/|:/.test(fs) || (fs === 'overlay' && mount === '/')
}

function readDisk(health: Health, value: string): void {
  const [fs = '', size = '', used = '', avail = '', pct = '', mount = ''] = value.split('|')
  if (!isVolume(fs, mount) || Number(size) <= 0) return
  health.disks.push({
    ...{ fs, size: Number(size) * 1024, used: Number(used) * 1024, avail: Number(avail) * 1024 },
    ...{ pct: parseInt(pct, 10) || 0, mount },
  })
}

const READERS: Record<string, Reader> = {
  HOST: (h, v) => (h.hostname = v),
  KERNEL: (h, v) => (h.kernel = v),
  OS: (h, v) => (h.os = v),
  UPTIME: (h, v) => v && (h.uptime = Number(v)),
  LOAD: (h, v) => v && (h.load = v.split(' ').map(Number)),
  CORES: (h, v) => Number(v) && (h.cores = Number(v)),
  CPU: (h, v) => (h.cpu = Number(v)),
  MEM: readMemory,
  DISK: readDisk,
}

export function parseHealth(out: string): Health {
  const health: Health = { disks: [] }
  for (const line of out.split('\n')) {
    const i = line.indexOf('=')
    const key = line.slice(0, i)
    if (i > 0 && Object.hasOwn(READERS, key)) READERS[key]?.(health, line.slice(i + 1).trim())
  }
  return health
}

export const SERVICES_CMD = 'systemctl list-units --type=service --all --no-legend --no-pager --plain 2>/dev/null'

export function parseServices(out: string): Required<ServiceUnit>[] {
  const list: Required<ServiceUnit>[] = []
  for (const line of out.split('\n')) {
    const m = /^(\S+\.service)\s+(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/.exec(line.trim())
    if (!m || m[2] === 'not-found') continue
    const [, unit = '', load = '', active = '', sub = '', desc = ''] = m
    list.push({ unit, load, active, sub, desc })
  }
  return list
}

/** the unit name ends up in a shell command: it is strictly restricted */
export const UNIT_RE = /^[\w@:.\\-]+\.service$/
export const SVC_ACTIONS = ['start', 'stop', 'restart']

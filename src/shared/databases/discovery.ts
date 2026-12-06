// Finding the databases of a server: the services, processes and listening ports of the snapshot, and the Docker
// containers of a database image (their environment gives the login they were started with).
import type { DbEngine } from '../ops/types'
import { CONTAINER, DEFAULT_PORT, ENGINES } from './common'

export const SNAPSHOT = `echo @@PS; ps -eo comm=,args= 2>/dev/null | grep -E '^(postgres|postmaster|mysqld|mariadbd|redis-server|valkey-server)[[:space:]]' | grep -v '^postgres[[:space:]]*postgres:'
echo @@SS; ss -ltnH 2>/dev/null || netstat -ltn 2>/dev/null
echo @@CLUSTERS; command -v pg_lsclusters >/dev/null 2>&1 && pg_lsclusters -h 2>/dev/null
echo @@BIN; for b in psql pg_dump mysql mariadb mysqldump mariadb-dump redis-cli docker gzip; do command -v $b >/dev/null 2>&1 && echo $b; done
echo @@SUDO; sudo -n true >/dev/null 2>&1 && echo nopass || echo no
echo @@UNITS; systemctl list-units --type=service --all --no-legend --plain 2>/dev/null | grep -Ei 'postgres|mysql|maria|redis|valkey'
echo @@END
`

/** an instance as the main process knows it: with the password a container was started with */
export interface FoundInstance {
  id: string
  engine: DbEngine
  flavor: string
  source: 'local' | 'docker'
  status: 'running' | 'stopped'
  port: number | null
  version: string | null
  cluster?: string
  logFile?: string | null
  unit?: string | null
  container?: string
  image?: string
  user?: string | null
  database?: string | null
  /** stays in the main process */
  secret?: string | null
}

export interface Snapshot {
  instances: FoundInstance[]
  bins: string[]
  sudo: 'nopass' | 'no'
}

/** the lines of each @@SECTION */
function sections(out: string): Record<string, string[]> {
  const found: Record<string, string[]> = {}
  let current: string[] | null = null
  for (const line of out.split('\n')) {
    const name = /^@@([A-Z]+)$/.exec(line.trim())?.[1]
    if (name) current = found[name] = []
    else if (current && line.trim()) current.push(line.replace(/\r$/, ''))
  }
  return found
}

interface Unit {
  unit: string
  active: string
}

/** what the snapshot tells about the machine, for each kind of instance */
interface Machine {
  units: Unit[]
  ports: Set<number>
  bins: Set<string>
  list: FoundInstance[]
}

const unitFor = (machine: Machine, pattern: RegExp): Unit | undefined => machine.units.find(u => pattern.test(u.unit))
const PG_UNIT = /^postgresql(@.*)?\.service$/
const MYSQL_UNIT = /^(mariadb|mysql|mysqld)\.service$/
const REDIS_UNIT = /^(redis|redis-server|valkey|valkey-server)(@.*)?\.service$/

function add(machine: Machine, instance: FoundInstance): void {
  if (!machine.list.some(found => found.id === instance.id)) machine.list.push(instance)
}

const local = (engine: DbEngine, port: number) => ({
  id: `local:${engine}:${port}`,
  engine,
  source: 'local' as const,
  port,
})

/** PostgreSQL clusters of Debian / Ubuntu (pg_lsclusters): version, port, status, log file */
function clusters(machine: Machine, lines: string[]): void {
  for (const line of lines) {
    const [version = '', cluster, port = '', status, , , log] = line.trim().split(/\s+/)
    if (!/^\d+(\.\d+)?$/.test(version) || !/^\d+$/.test(port)) continue
    const unit =
      unitFor(machine, new RegExp(`^postgresql@${version}-${cluster}\\.service$`)) ?? unitFor(machine, PG_UNIT)
    add(machine, {
      ...local('postgres', Number(port)),
      ...{ flavor: 'PostgreSQL', version, cluster: `${version}/${cluster}` },
      status: /online/.test(String(status)) ? 'running' : 'stopped',
      logFile: String(log).startsWith('/') ? (log as string) : null,
      unit: unit ? unit.unit : null,
    })
  }
}

const portIn = (args: string, pattern: RegExp): number | null => {
  const port = pattern.exec(args)?.[1]
  return port ? Number(port) : null
}

function postgresProcess(machine: Machine, args: string): FoundInstance {
  const configured = args.includes('config_file=') && machine.list.find(found => found.engine === 'postgres')?.port
  const port = portIn(args, /\s-p\s*(\d+)/) || configured || 5432
  return {
    ...{ ...local('postgres', port), flavor: 'PostgreSQL', version: /postgresql\/(\d+)/.exec(args)?.[1] ?? null },
    ...{ status: 'running', logFile: null, unit: unitFor(machine, PG_UNIT)?.unit ?? null },
  }
}

function mysqlProcess(machine: Machine, command: string, args: string): FoundInstance {
  const maria = command === 'mariadbd' || /maria/i.test(args)
  return {
    ...{ ...local('mysql', portIn(args, /--port[= ](\d+)/) || 3306), flavor: maria ? 'MariaDB' : 'MySQL' },
    ...{ version: null, status: 'running', logFile: /--log-error=(\/\S+)/.exec(args)?.[1] ?? null },
    unit: unitFor(machine, MYSQL_UNIT)?.unit ?? null,
  }
}

function redisProcess(machine: Machine, command: string, args: string): FoundInstance {
  return {
    ...{ ...local('redis', portIn(args, /:(\d+)/) || 6379), flavor: command.startsWith('valkey') ? 'Valkey' : 'Redis' },
    ...{ version: null, status: 'running', logFile: null, unit: unitFor(machine, REDIS_UNIT)?.unit ?? null },
  }
}

/** the database processes (ps): their port is on their command line, or the engine's default */
function processes(machine: Machine, lines: string[]): void {
  for (const line of lines) {
    const command = line.trim().split(/\s+/)[0] ?? ''
    const args = line.trim().slice(command.length).trim()
    if (/^(postgres|postmaster)$/.test(command)) add(machine, postgresProcess(machine, args))
    else if (/^(mysqld|mariadbd)$/.test(command)) add(machine, mysqlProcess(machine, command, args))
    else if (/^(redis-server|valkey-server)$/.test(command)) add(machine, redisProcess(machine, command, args))
  }
}

/** a process list hidden from this account (hidepid): the usual ports, when the client is installed */
function listening(machine: Machine): void {
  const clients: Array<[DbEngine, number, string[]]> = [
    ['postgres', 5432, ['psql']],
    ['mysql', 3306, ['mysql', 'mariadb']],
    ['redis', 6379, ['redis-cli']],
  ]
  for (const [engine, port, bins] of clients) {
    if (!machine.ports.has(port) || machine.list.some(found => found.engine === engine && found.port === port)) continue
    if (!bins.some(bin => machine.bins.has(bin))) continue
    add(machine, {
      ...{ ...local(engine, port), flavor: ENGINES[engine], version: null, status: 'running' },
      ...{ logFile: null, unit: null },
    })
  }
}

/** MariaDB and Valkey run as the MySQL and Redis engines */
function flavorOf(unit: string, engine: string): string {
  if (/maria/.test(unit)) return 'MariaDB'
  return /valkey/.test(unit) ? 'Valkey' : engine
}

/** the installed services that are stopped */
function stopped(machine: Machine): void {
  const services: Array<[DbEngine, RegExp]> = [
    ['postgres', PG_UNIT],
    ['mysql', MYSQL_UNIT],
    ['redis', /^(redis|redis-server|valkey|valkey-server)\.service$/],
  ]
  for (const [engine, pattern] of services) {
    const unit = unitFor(machine, pattern)
    if (!unit || unit.unit === 'postgresql.service' || unit.active === 'active') continue
    if (machine.list.some(found => found.engine === engine)) continue
    const flavor = flavorOf(unit.unit, ENGINES[engine])
    add(machine, {
      ...{ ...local(engine, DEFAULT_PORT[engine]), flavor, version: null, status: 'stopped' },
      ...{ logFile: null, unit: unit.unit },
    })
  }
}

/** a listening port of `ss -ltn` (or netstat) */
const portOf = (line: string): number => {
  const local = /[:.](\d+)\s+\S+[:.](?:\*|\d+)\s*$/.exec(line.trim().replace(/\s+users:.*$/, ''))
  return Number((local ?? /:(\d+)\s/.exec(line))?.[1] ?? 0)
}

/** the output of SNAPSHOT -> the instances found, the clients installed, whether sudo needs a password */
export function parseSnapshot(out: string): Snapshot {
  const found = sections(out)
  const machine: Machine = {
    units: (found.UNITS ?? [])
      .map(line => line.trim().split(/\s+/))
      .map(([unit = '', , active = '']) => ({ unit, active })),
    ports: new Set((found.SS ?? []).map(portOf).filter(Boolean)),
    bins: new Set((found.BIN ?? []).map(bin => bin.trim())),
    list: [],
  }
  clusters(machine, found.CLUSTERS ?? [])
  processes(machine, found.PS ?? [])
  listening(machine)
  stopped(machine)
  return { instances: machine.list, bins: [...machine.bins], sudo: found.SUDO?.[0] === 'nopass' ? 'nopass' : 'no' }
}

/** [engine, image name, flavor] */
const IMAGES: ReadonlyArray<readonly [DbEngine, RegExp, string]> = [
  ['postgres', /(^|\/)(postgres|postgis|timescaledb[\w-]*|postgresql|pgvector)(:|@|$)/i, 'PostgreSQL'],
  ['mysql', /(^|\/)(mariadb)(:|@|$)/i, 'MariaDB'],
  ['mysql', /(^|\/)(mysql|mysql-server|percona[\w-]*)(:|@|$)/i, 'MySQL'],
  ['redis', /(^|\/)(valkey)(:|@|$)/i, 'Valkey'],
  ['redis', /(^|\/)(redis|redis-stack[\w-]*)(:|@|$)/i, 'Redis'],
]

/** the engine of a Docker image, null for an image that is not a database */
export const imageEngine = (image: string | undefined): readonly [DbEngine, RegExp, string] | null =>
  IMAGES.find(([, pattern]) => pattern.test(image ?? '')) ?? null

/** what `docker inspect` says of a container */
export interface Inspected {
  Name?: string
  Config?: { Env?: string[]; Entrypoint?: string[] | null; Cmd?: string[] | null }
}

const environment = (info: Inspected): Record<string, string> =>
  Object.fromEntries(
    (info.Config?.Env ?? []).map(entry => [entry.slice(0, entry.indexOf('=')), entry.slice(entry.indexOf('=') + 1)]),
  )

/** the password the container was started with: redis --requirepass, or the image's variables */
function secretOf(engine: DbEngine, env: Record<string, string>, command: string[]): string | null {
  if (engine === 'redis') {
    const at = command.indexOf('--requirepass')
    return (at >= 0 ? command[at + 1] : undefined) || env.REDIS_PASSWORD || null
  }
  if (engine === 'mysql') return env.MYSQL_ROOT_PASSWORD || env.MARIADB_ROOT_PASSWORD || null
  return env.POSTGRES_PASSWORD || null
}

function loginOf(engine: DbEngine, env: Record<string, string>): Pick<FoundInstance, 'user' | 'database'> {
  if (engine === 'postgres')
    return { user: env.POSTGRES_USER || 'postgres', database: env.POSTGRES_DB || env.POSTGRES_USER || 'postgres' }
  return { user: engine === 'mysql' ? 'root' : null, database: env.MYSQL_DATABASE || env.MARIADB_DATABASE || null }
}

function readJson(line: string): { Names?: string; Image?: string; State?: string } | null {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

/** a container of a database image, with the login and password it was started with */
function containerInstance(
  container: { Names?: string; Image?: string; State?: string },
  [engine, , flavor]: readonly [DbEngine, RegExp, string],
  info: Inspected,
): FoundInstance {
  const env = environment(info)
  const name = container.Names ?? ''
  const image = container.Image ?? ''
  return {
    ...{ id: `docker:${name}`, engine, flavor, source: 'docker', container: name, image },
    version: /:([\w.-]+)$/.exec(image)?.[1] ?? null,
    ...{ status: container.State === 'running' ? 'running' : 'stopped', port: null, ...loginOf(engine, env) },
    secret: secretOf(engine, env, [...(info.Config?.Entrypoint ?? []), ...(info.Config?.Cmd ?? [])]),
  }
}

/** the containers of a database image (`docker ps -a --format '{{json .}}'` lines), with their inspected settings */
export function parseContainers(lines: string[], inspected: Inspected[] | null | undefined): FoundInstance[] {
  const found: FoundInstance[] = []
  for (const container of lines.map(readJson)) {
    const kind = imageEngine(container?.Image)
    const name = container?.Names ?? ''
    if (!container || !kind || !CONTAINER.test(name)) continue
    const info = (inspected ?? []).find(details => (details.Name ?? '').replace(/^\//, '') === name) ?? {}
    found.push(containerInstance(container, kind, info))
  }
  return found
}

/** what the interface may see of an instance */
export function publicInstance({ secret, ...rest }: FoundInstance): Omit<FoundInstance, 'secret'> & {
  autoSecret: boolean
} {
  return { ...rest, autoSecret: !!secret }
}

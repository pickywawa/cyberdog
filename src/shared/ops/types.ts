// Server operations: health, services, processes, scheduled tasks, certificates, keys, logs, Docker, Kubernetes,
// databases. The parsers live next to these types (shared/<feature>/); fields the interface does not rely on stay open.

export interface HealthReport {
  latencyMs: number
  connectMs?: number
  ts: number
  [metric: string]: unknown
}

export interface ServiceUnit {
  unit: string
  load?: string
  active: string
  sub?: string
  desc?: string
}

export type ServiceAction = 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable'

/** a line of a crontab (the user's, or a file of /etc/cron.d run as the user it names) */
export interface CronEntry {
  id: string
  source: 'user' | 'file'
  file: string | null
  /** its line in the crontab, and the text it had (an edit checks both) */
  line: number
  raw: string
  /** commented out by Cyberdog */
  disabled: boolean
  /** the comment just above it */
  name: string
  labelLine: number | null
  env: Record<string, string>
  schedule: string
  user: string | null
  command: string
}

/** a script of /etc/cron.hourly, daily, weekly or monthly */
export interface PeriodicJob {
  id: string
  source: 'periodic'
  period: string
  file: string
  user: string
  command: string
}

export interface SystemdTimer {
  id: string
  source: 'timer'
  name: string
  /** the service it starts */
  unit: string
  description: string
  active: string
  enabled: string
  schedule: string
  persistent: boolean
  /** seconds since the epoch */
  next: number | null
  last: number | null
  /** the result of the service's last run ('success'…) */
  result: string
  status: number | null
  running: boolean
  fragment: string
}

export interface ScheduleSnapshot {
  /** the server's clock (seconds) and its offset to UTC (seconds): its wall clock */
  now: number
  offset: number
  tz: string
  me: string
  cron: { available: boolean; text?: string }
  entries: CronEntry[]
  periodic: PeriodicJob[]
  /** the unit of the cron daemon, for its journal */
  cronService: string
  timers: SystemdTimer[]
}

export interface CronDraft {
  name: string
  schedule: string
  command: string
}

/** an edit of the connected user's crontab; but for a new line, the line must still be the one shown */
export type ScheduleEdit =
  | { type: 'add'; entry: CronDraft }
  | { type: 'update'; entry: CronDraft; line: number; raw: string }
  | { type: 'toggle' | 'delete'; line: number; raw: string }

export interface TaskRef {
  source?: 'periodic' | 'cron' | string
  id: string
  raw?: string
}

export type TimerAction = 'start' | 'enable' | 'disable'

export interface Certificate {
  /** SHA-256 */
  fingerprint: string
  subject: string
  issuer: string
  isCA: boolean
  /** subjectAltName: "DNS:example.com, DNS:www.example.com" */
  domains: string
  validFrom: number
  validTo: number
  /** the files holding it */
  paths: string[]
  /** its Certbot name (/etc/letsencrypt/live/<name>/): it can be renewed */
  certName?: string
}

export interface CertificateScan {
  certbot: boolean
  truncated: boolean
  certificates: Certificate[]
  scannedAt: number
}

export interface CertificateScanOptions {
  directory?: string
  sudo?: boolean
}

/** a line of the server's ~/.ssh/authorized_keys */
export interface AuthorizedKey {
  name: string
  type: string
  fingerprint: string
  publicKey: string
}

export interface LocalKey {
  id: string
  name: string
  type?: string
  fingerprint?: string
  publicKey?: string
  privatePath?: string
  publicPath?: string
  hasPrivate?: boolean
  encrypted?: boolean
  error?: string
}

export interface PrivateKeyInfo {
  path: string
  /** the path as shown, ~/… inside the home folder */
  label?: string
  type?: string
  encrypted?: boolean
  [field: string]: unknown
}

export interface KeyGeneration {
  name: string
  type?: string
  comment?: string
  passphrase?: string
}

export type LogSpec =
  | { kind: 'journal'; unit?: string; pid?: number; sudo?: boolean }
  | { kind: 'file'; path: string; sudo?: boolean }
  | { kind: 'docker'; id: string; sudo?: boolean }
  | {
      kind: 'kube'
      context?: string
      namespace?: string
      pod?: string
      container?: string
      type?: string
      name?: string
      sudo?: boolean
    }

export interface LogLine {
  m: string
  err?: boolean
  [field: string]: unknown
}

export interface LogFavorite {
  id: string
  name: string
  /** the source of the logs panel: its key, and the unit or the file it needs */
  source?: { key: string; unit?: string; path?: string }
  text: string
  level: string
}

export interface DockerContainer {
  id: string
  name: string
  image: string
  state: string
  status: string
  ports: string
  compose: boolean
  sudo: boolean
  cpu: number | null
  mem: number | null
  memUsage?: string
}

export interface DockerImage {
  id: string
  repo: string
  tag: string
  size: string
  created: string
}

export interface DockerInspection {
  rows: Array<[key: string, value: string | string[]]>
  raw: string
}

export type DockerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause'

export type KubeKind = 'pods' | 'workloads' | 'services' | 'ingresses' | 'nodes' | 'events'

/** a resource targeted by kubectl: the list of a kind, or one resource (its describe/yaml, an action, its logs) */
export interface KubeQuery {
  kind?: KubeKind
  context?: string
  namespace?: string
  /** the singular type of one resource: pod, deployment, service… */
  type?: string
  name?: string
  action?: 'delete' | 'restart' | 'scale'
  replicas?: number
  format?: 'describe' | 'yaml'
}

export interface KubeInfo {
  bin: string
  sudo: boolean
  contexts: string[]
  current: string
}

export type KubeLevel = 'ok' | 'warn' | 'crit' | 'idle'

interface KubeResource {
  name: string
  namespace: string
  /** ms since the epoch, 0 when unknown */
  created: number
  level: KubeLevel
}

export interface KubePod extends KubeResource {
  kind: 'Pod'
  type: 'pod'
  status: string
  /** "1/2" containers ready */
  ready: string
  restarts: number
  /** why a container last ended (OOMKilled…) */
  lastTerm: string
  node: string
  ip: string
  containers: string[]
  images: string[]
  owner: string
  /** from `kubectl top` (millicores, bytes) */
  cpu?: number
  memory?: number
}

export interface KubeWorkload extends KubeResource {
  kind: 'Deployment' | 'StatefulSet' | 'DaemonSet'
  type: 'deployment' | 'statefulset' | 'daemonset'
  ready: string
  desired: number
  updated: number
  images: string[]
  scalable: boolean
}

export interface KubeService extends KubeResource {
  kind: 'Service'
  type: 'service'
  svcType: string
  clusterIP: string
  external: string[]
  ports: string[]
}

export interface KubeIngress extends KubeResource {
  kind: 'Ingress'
  type: 'ingress'
  hosts: string[]
  routes: string[]
  address: string[]
  className: string
  tls: boolean
}

export interface KubeNode extends KubeResource {
  kind: 'Node'
  type: 'node'
  status: string
  pressure: string[]
  roles: string[]
  version: string
  os: string
  /** the capacity, as Kubernetes writes it ("4", "8029804Ki") */
  cpu: string
  memory: string
  ip: string
}

export interface KubeEvent extends KubeResource {
  kind: 'Event'
  type: 'event'
  last: number
  eventType: string
  reason: string
  message: string
  /** "Pod/web-1" */
  object: string
  /** the singular type of that object, when Cyberdog knows it */
  objectType: string | null
  objectName: string
  count: number
}

export type KubeItem = KubePod | KubeWorkload | KubeService | KubeIngress | KubeNode | KubeEvent

export interface KubeList {
  items: KubeItem[]
  metrics: boolean
  sudo: boolean
  bin: string
}

export interface DbLogin {
  user: string
  database?: string
  pass?: string
  keepPass?: boolean
}

export type DbEngine = 'postgres' | 'mysql' | 'redis'

/** a database found on the server: a service, a process or a Docker container */
export interface DbInstance {
  id: string
  engine: DbEngine
  /** PostgreSQL, MySQL, MariaDB, Redis, Valkey */
  flavor: string
  source: 'local' | 'docker'
  status: 'running' | 'stopped'
  port?: number
  version?: string | null
  cluster?: string
  container?: string
  image?: string
  unit?: string | null
  /** the database the container was created with */
  database?: string
  login: { user: string; database: string; hasPass: boolean } | null
}

export interface DbDiscovery {
  sudo: string
  bins: string[]
  instances: DbInstance[]
}

export type DbCell = string | null

/** the result of a statement: a table of rows (SQL), the rows changed, or the reply of a Redis command */
export interface DbTable {
  statement: string
  columns?: string[]
  rows: DbCell[][]
  /** the number of rows, when more were found than kept */
  total?: number
  truncated?: boolean
  affected?: number
  text?: string
}

export interface DbResult {
  results: DbTable[]
  error?: { message: string; statement?: string } | null
  /** the script stopped at the first error, or after too many statements */
  cut?: boolean
  ms?: number
}

/** Redis: a key of the list, its value, a client */
export interface RedisKey {
  key: string
  type: string
  ttl: number
}

export interface RedisValue {
  type: string
  ttl: number
  memory?: number
  value: unknown
  length: number | null
}

export interface RedisClient {
  id: string
  addr: string
  name?: string
  db: string
  cmd?: string
  age?: string
  idle?: string
}

export interface DbRunOptions {
  db?: string
  readOnly?: boolean
}

export type DbLogSource =
  | { kind: 'docker'; id: string }
  | { kind: 'file'; path: string; sudo: boolean }
  | { kind: 'journal'; unit: string; sudo: boolean }

export interface ActionRun {
  code: number
  out: string
  ms: number
}

export type ActionVars = Record<string, string>

export type PackageManager = 'apt' | 'dnf' | 'yum' | 'apk'

export interface PackageUpdate {
  name: string
  /** the version to install */
  version: string
  security: boolean
}

/** the updates of the system packages of a server */
export interface PackageUpdates {
  /** null: no package manager known (apt, dnf, yum, apk) */
  manager: PackageManager | null
  count: number
  /** the security updates; null when the manager does not say (apk) */
  security: number | null
  updates: PackageUpdate[]
  /** a reboot is needed (a new kernel, or libraries in use replaced) */
  reboot: boolean
  ts: number
}

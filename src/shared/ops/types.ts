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

export interface ProcessInfo {
  pid: number
  ppid?: number
  user?: string
  name?: string
  cmd?: string
  [field: string]: unknown
}

export interface ProcessSnapshot {
  list: ProcessInfo[]
  hz: number
  uptime: number
  total: number
  idle: number
  memTotal: number
  memUsed: number
}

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
  | { kind: 'kube'; [field: string]: unknown }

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

export interface KubeQuery {
  kind?: string
  namespace?: string
  name?: string
  context?: string
  [field: string]: unknown
}

export interface KubeInfo {
  bin: string
  sudo: boolean
  contexts: string[]
  current: string
}

export interface KubeList {
  items: Array<Record<string, unknown>>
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

export interface DbInstance {
  id: string
  engine: 'postgres' | 'mysql' | 'redis' | string
  login: { user: string; database: string; hasPass: boolean } | null
  [field: string]: unknown
}

export interface DbDiscovery {
  sudo: string
  bins: string[]
  instances: DbInstance[]
}

export interface DbResult {
  results: Array<Record<string, unknown>>
  error?: { message: string } | null
  cut?: boolean
  ms?: number
  [field: string]: unknown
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

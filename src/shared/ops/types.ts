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

export interface ScheduleSnapshot {
  me: string
  entries: Array<{ id: string; raw: string; user?: string; command: string; [field: string]: unknown }>
  periodic: Array<{ id: string; file: string; [field: string]: unknown }>
  [field: string]: unknown
}

export interface ScheduleEdit {
  [field: string]: unknown
}

export interface TaskRef {
  source?: 'periodic' | 'cron' | string
  id: string
  raw?: string
}

export type TimerAction = 'start' | 'enable' | 'disable'

export interface Certificate {
  fingerprint: string
  certName?: string
  validFrom: number
  validTo: number
  [field: string]: unknown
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

export interface AuthorizedKey {
  type: string
  fingerprint: string
  comment?: string
  [field: string]: unknown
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
  rows: Array<[string, string]> | Array<Record<string, unknown>>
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

// The saved synchronized folder pairs (one JSON file) and the snapshot of each pair's last synchronization
// (one file per pair, sync.ts says what it holds).
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_EXCLUDES, type Snapshot } from './sync'

/** a pair as it is saved; id null: a one-off comparison (the two panes of a tab) */
export interface SyncPair {
  id: string | null
  serverId: string
  local: string
  remote: string
  deleteRemote: boolean
  excludes: string
  watch: boolean
  /** sandboxed build: the security-scoped bookmark of the local folder */
  bookmark?: string
  lastSync?: number
  created: number
}

/** what a pair is made from (saved data, the window's form) */
export interface PairInput {
  id?: string | null
  serverId?: unknown
  local?: unknown
  remote?: unknown
  deleteRemote?: unknown
  excludes?: unknown
  watch?: unknown
  bookmark?: string
  lastSync?: number
  created?: number
}

export function cleanPair(p: PairInput): SyncPair {
  return {
    ...{ id: p.id ?? null, serverId: String(p.serverId), local: String(p.local), remote: String(p.remote || '/') },
    deleteRemote: !!p.deleteRemote,
    excludes: p.excludes == null ? DEFAULT_EXCLUDES : String(p.excludes),
    watch: !!p.watch,
    ...(p.bookmark ? { bookmark: p.bookmark } : {}),
    ...(p.lastSync ? { lastSync: p.lastSync } : {}),
    created: p.created || Date.now(),
  }
}

const isSaved = (p: PairInput | null): p is PairInput => !!(p?.id && p.local && p.serverId)

export class SyncStore {
  constructor(
    private readonly file: string,
    private readonly dir: string,
  ) {}

  load(): SyncPair[] {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as (PairInput | null)[]
      return saved.filter(isSaved).map(cleanPair)
    } catch {
      return []
    }
  }

  persist(pairs: SyncPair[]): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(pairs, null, 1))
      fs.renameSync(this.file + '.tmp', this.file)
    } catch {
      // the pairs stay in memory; the next change tries again
    }
  }

  snapFile(id: string): string {
    return path.join(this.dir, id.replace(/[^\w-]/g, '') + '.json')
  }

  snapshot(id: string): Snapshot {
    try {
      return JSON.parse(fs.readFileSync(this.snapFile(id), 'utf8')) as Snapshot
    } catch {
      return {}
    }
  }

  saveSnapshot(id: string, snap: Snapshot): void {
    try {
      fs.mkdirSync(this.dir, { recursive: true })
      fs.writeFileSync(this.snapFile(id), JSON.stringify(snap))
    } catch {
      // the next run compares against the older snapshot
    }
  }

  forget(id: string): void {
    fs.rmSync(this.snapFile(id), { force: true })
  }
}

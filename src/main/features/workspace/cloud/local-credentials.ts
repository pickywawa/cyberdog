// The secrets of shared servers that stay on this device (not synchronized with the team), encrypted, per account and
// per endpoint: a server that changes host, port or user does not keep them.
import { readSealed, writeSealed, type SecretStorage } from '../sealed-file'

/** what is kept for a server: sealed password or key, or the path of a key file */
export interface LocalSecrets {
  authMode?: string | null
  pass?: string | null
  key?: string | null
  keyData?: string | null
  fp?: string
  [field: string]: unknown
}

export interface Endpoint {
  id: string
  host?: unknown
  port?: unknown
  user?: unknown
  authMode?: string | null
  hasSyncedCredential?: boolean
  syncedCredential?: unknown
  [field: string]: unknown
}

type Records = Record<string, LocalSecrets>

export class LocalCredentials {
  constructor(
    private readonly storage: SecretStorage,
    readonly file: string,
    private readonly userId: () => string | undefined,
  ) {}

  private idOf(s: Endpoint): string {
    return JSON.stringify([this.userId(), s.id, s.host, s.port, s.user])
  }

  private records(): Records {
    return readSealed<Records>(this.storage, this.file) || {}
  }

  of(s: Endpoint): LocalSecrets {
    return this.records()[this.idOf(s)] || {}
  }

  /** how a server authenticates locally (not for servers whose secret is shared) */
  localAuth(s: Endpoint): { authMode?: string | null; hasStoredKey?: boolean } {
    try {
      const local = this.of(s)
      if (s.hasSyncedCredential) return {}
      return { authMode: local.authMode || (local.key ? 'key' : s.authMode), hasStoredKey: !!local.keyData }
    } catch {
      return {}
    }
  }

  localKey(s: Endpoint): string | undefined {
    try {
      return this.of(s).key || undefined
    } catch {
      return undefined
    }
  }

  hasPassword(s: Endpoint): boolean {
    try {
      return !!this.of(s).pass
    } catch {
      return false
    }
  }

  save(s: Endpoint, patch: LocalSecrets): void {
    const records = this.records()
    const id = this.idOf(s)
    records[id] = { ...records[id], ...patch }
    writeSealed(this.storage, this.file, records)
  }

  clear(): void {
    writeSealed(this.storage, this.file, null)
  }

  /** a server from the team, with what this device keeps for it; a shared secret wins over local ones */
  merge<T extends Endpoint>(fresh: T): T & LocalSecrets {
    const local = this.of(fresh)
    const merged: T & LocalSecrets = {
      ...fresh,
      ...local,
      authMode: local.authMode || (local.key ? 'key' : fresh.authMode),
      syncedCredential: fresh.syncedCredential,
    }
    if (fresh.syncedCredential) {
      merged.authMode = fresh.authMode
      delete merged.pass
      delete merged.key
      delete merged.keyData
    }
    return merged
  }
}

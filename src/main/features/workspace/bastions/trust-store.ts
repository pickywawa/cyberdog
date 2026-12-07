// The host keys trusted for the servers of routes (route-model.ts trustKey -> fingerprint), encrypted on disk.
import path from 'node:path'
import { readSealed, requireSecure, writeSealed, type SecretStorage } from '../sealed-file'

type Trusted = Record<string, string>

export class TrustStore {
  private readonly file: string
  private trusted: Trusted | null = null

  constructor(
    private readonly storage: SecretStorage,
    directory: string,
    private readonly onTrust: () => void = () => {},
  ) {
    this.file = path.join(directory, 'bastion-trust.bin')
  }

  private read(): Trusted {
    requireSecure(this.storage)
    this.trusted ??= readSealed<Trusted>(this.storage, this.file) ?? {}
    return this.trusted
  }

  /** the fingerprint trusted for this position of a route */
  known(key: string): string | undefined {
    return this.read()[key]
  }

  trust(key: string, fingerprint: string): void {
    const next = { ...this.read(), [key]: fingerprint }
    writeSealed(this.storage, this.file, next)
    this.trusted = next
    this.onTrust()
  }

  forget(keys: string[]): void {
    const next = { ...this.read() }
    for (const key of keys) Reflect.deleteProperty(next, key)
    writeSealed(this.storage, this.file, next)
    this.trusted = next
  }
}

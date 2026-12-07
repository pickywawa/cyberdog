// Files encrypted with the operating system's secure storage (Electron safeStorage). Writing refuses a store that would
// keep them in plain text (Linux "basic_text").
import fs from 'node:fs'
import path from 'node:path'

/** what is used of Electron's safeStorage */
export interface SecretStorage {
  isEncryptionAvailable(): boolean
  getSelectedStorageBackend?(): string
  encryptString(text: string): Buffer
  decryptString(data: Buffer): string
}

/** throws `code` when secrets could not be kept encrypted */
export function requireSecure(storage: SecretStorage, code = 'secure_storage_unavailable'): void {
  if (!storage.isEncryptionAvailable() || storage.getSelectedStorageBackend?.() === 'basic_text') throw new Error(code)
}

/** the decrypted JSON of a file, null when there is none */
export function readSealed<T>(storage: SecretStorage, file: string, code?: string): T | null {
  if (!fs.existsSync(file)) return null
  requireSecure(storage, code)
  return JSON.parse(storage.decryptString(fs.readFileSync(file))) as T
}

/** writes the encrypted JSON (owner only) through a temporary file; null removes the file */
export function writeSealed(storage: SecretStorage, file: string, value: unknown, code?: string): void {
  if (value === null) {
    fs.rmSync(file, { force: true })
    return
  }
  requireSecure(storage, code)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.tmp'
  try {
    fs.writeFileSync(temp, storage.encryptString(JSON.stringify(value)), { mode: 0o600 })
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

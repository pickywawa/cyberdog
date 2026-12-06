// Secrets at rest: encrypted with the operating system's keychain (Electron safeStorage), stored as base64.
import { safeStorage } from 'electron'

export const keychainAvailable = (): boolean => safeStorage.isEncryptionAvailable()

export function encryptSecret(value: string, unavailableMessage: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error(unavailableMessage)
  return safeStorage.encryptString(value).toString('base64')
}

export function decryptSecret(value: string | undefined): string | undefined {
  return value ? safeStorage.decryptString(Buffer.from(value, 'base64')) : undefined
}

/** Decrypts, or '' when the value cannot be read anymore (another keychain, a damaged file). */
export function decryptOrEmpty(value: string | undefined): string {
  try {
    return decryptSecret(value) ?? ''
  } catch {
    return ''
  }
}

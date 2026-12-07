// A server's credentials: switching between password and key, keeping the secrets sealed by the keychain, and
// turning a credential synced by a team into a local one.
import { describe, expect, it } from 'vitest'
import { createServerAuth, type Credential } from '../../../src/main/features/workspace/server-auth'

const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from('sealed:' + s),
  decryptString: (b: Buffer) => b.toString().replace(/^sealed:/, ''),
}
const auth = createServerAuth({
  storage,
  readPrivateKey: (file: string) => ({ text: 'private:' + file }),
  keyPassphrase: (id: string) => (id === 'cloud:s' ? 'passphrase' : undefined),
} as never)
const synced: Credential = { kind: 'key', privateKey: 'remote-key' }
/** the password or the key a credential holds */
const secretOf = (credential: Credential | undefined) =>
  credential?.kind === 'password' ? credential.password : credential?.privateKey

describe('server credentials', () => {
  it('a password is used as is, saved sealed, and forgets the key', () => {
    const prepared = auth.prepare({ authMode: 'password', pass: 'secret' })
    expect(secretOf(prepared.credential)).toBe('secret')
    expect(prepared.local.key).toBeNull()
    expect(prepared.local.pass).not.toContain('secret')
  })

  it('a key is read from its file and forgets the password', () => {
    const prepared = auth.prepare({ authMode: 'key', key: '/key' })
    expect(secretOf(prepared.credential)).toBe('private:/key')
    expect(prepared.local.pass).toBeNull()
    expect(prepared.local.key).toBe('/key')
  })

  it('a key synced by a team is kept sealed locally, with its passphrase', () => {
    const localized = auth.prepare({ authMode: 'key' }, { syncedCredential: synced })
    expect(localized.local.key).toBeNull()
    expect(localized.local.keyData).toBeTruthy()
    expect(String(auth.connection({ ...localized.local, id: 's', authMode: 'key' })?.privateKey)).toBe('remote-key')
    expect(auth.connection({ id: 's', authMode: 'key', syncedCredential: synced })?.passphrase).toBe('passphrase')
  })

  it('a synced password is used, and a key alone does not make a password login', () => {
    const localized = auth.prepare({ authMode: 'key' }, { syncedCredential: synced })
    const shared: Credential = { kind: 'password', password: 'shared' }
    expect(auth.connection({ authMode: 'password', syncedCredential: shared })?.password).toBe('shared')
    expect(auth.connection({ authMode: 'password', keyData: localized.local.keyData })).toBeNull()
  })

  it('refuses to save a secret without the keychain', () => {
    const insecure = createServerAuth({
      storage: { isEncryptionAvailable: () => false },
      readPrivateKey: () => {},
    } as never)
    expect(() => insecure.prepare({ pass: 'secret' })).toThrow(/secure_storage_unavailable/)
  })
})

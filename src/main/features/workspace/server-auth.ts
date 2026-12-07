// How a server authenticates. Secrets only cross the renderer boundary when explicitly entered; saved secrets stay in
// the main process, encrypted.
import { requireSecure, type SecretStorage } from './sealed-file'

export type AuthMode = 'password' | 'key'

/** a secret shared with a team (synchronized credential) */
export type Credential = { kind: 'password'; password: string } | { kind: 'key'; privateKey: string }

/** where the secrets of a server come from */
export interface AuthSource {
  id?: string
  authMode?: string | null
  pass?: string | null
  key?: string | null
  keyData?: string | null
  syncedCredential?: Credential
}

/** what the window sent */
export interface AuthInput {
  authMode?: string
  pass?: string
  key?: string
}

/** what the server record keeps locally (sealed secrets, or the path of a key file) */
export interface LocalAuth {
  authMode: AuthMode
  pass: string | null
  key: string | null
  keyData: string | null
}

export interface PreparedAuth {
  mode: AuthMode
  credential?: Credential
  local: LocalAuth
}

export interface ConnectionSecrets {
  password?: string
  privateKey?: Buffer
  passphrase?: string
}

export interface ServerAuthDeps {
  storage: SecretStorage
  readPrivateKey(file: string): { text: string }
  keyPassphrase?(id: string): string | undefined
}

export interface ServerAuth {
  prepare(d: AuthInput, source?: AuthSource): PreparedAuth
  connection(s: AuthSource): ConnectionSecrets | null
}

function modeOf(d: AuthInput, source: AuthSource): AuthMode {
  const mode = d.authMode || source.authMode || (source.key || source.keyData ? 'key' : 'password')
  if (mode !== 'password' && mode !== 'key') throw new Error('invalid_credential')
  return mode
}

export function createServerAuth({ storage, readPrivateKey, keyPassphrase }: ServerAuthDeps): ServerAuth {
  const seal = (value: string): string => {
    requireSecure(storage)
    return storage.encryptString(value).toString('base64')
  }
  const open = (value: string | null | undefined): string | undefined =>
    value ? storage.decryptString(Buffer.from(value, 'base64')) : undefined

  function passwordOf(d: AuthInput, source: AuthSource): Credential | undefined {
    const synced = source.syncedCredential?.kind === 'password' ? source.syncedCredential.password : undefined
    const password = d.pass || synced || open(source.pass)
    return password ? { kind: 'password', password } : undefined
  }

  function keyOf(path: string | null | undefined, source: AuthSource): Credential | undefined {
    const synced = source.syncedCredential?.kind === 'key' ? source.syncedCredential.privateKey : undefined
    const privateKey = path ? readPrivateKey(path).text : synced || open(source.keyData)
    return privateKey ? { kind: 'key', privateKey } : undefined
  }

  function prepare(d: AuthInput, source: AuthSource = {}): PreparedAuth {
    const mode = modeOf(d, source)
    const path = mode === 'key' ? d.key || source.key : undefined
    const credential = mode === 'password' ? passwordOf(d, source) : keyOf(path, source)
    const local: LocalAuth = { authMode: mode, pass: null, key: null, keyData: null }
    if (credential?.kind === 'password') local.pass = seal(credential.password)
    if (credential?.kind === 'key') {
      if (path) local.key = path
      else local.keyData = seal(credential.privateKey)
    }
    return { mode, credential, local }
  }

  function connection(s: AuthSource): ConnectionSecrets | null {
    const synced = s.syncedCredential
    if (synced?.kind === 'password' && s.authMode !== 'key') return { password: synced.password }
    const privateKey = synced?.kind === 'key' ? synced.privateKey : open(s.keyData)
    if (!privateKey || s.authMode === 'password') return null
    return { privateKey: Buffer.from(privateKey), passphrase: keyPassphrase?.(s.key || 'cloud:' + s.id) }
  }

  return { prepare, connection }
}

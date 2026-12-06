// An entry read from another client, as the data the server form saves, or null when it cannot become a server.
import path from 'node:path'
import { storageFields } from '../../../shared/servers/server-type'
import { readPrivateKey } from '../keys/local-ssh-keys'
import type { Entry, PasswordState } from './client-import'

/** what servers:save takes */
export interface ImportDraft {
  name: string
  host: string
  user: string
  type?: string
  port?: number
  key?: string
  security?: string
  url?: string
  region?: string
  bucket?: string
  [field: string]: unknown
}

export interface Normalized {
  data: ImportDraft
  group: string
  pass: string
  pw: PasswordState
  /** the identity used to find the server among the saved ones */
  match: string
  /** a private key was named but cannot be read: the server is imported without it */
  keyDropped: boolean
  /** the jump hosts, each one a bastion server */
  jumps?: Normalized[]
}

export interface ImportUser {
  home: string
  localUser: string
}

/** type|host|port|user, in lower case */
export const serverKey = (server: { type?: string; host?: unknown; port?: unknown; user?: unknown }): string =>
  [
    server.type || 'ssh',
    String(server.host || '').toLowerCase(),
    Number(server.port) || 22,
    String(server.user || '').toLowerCase(),
  ].join('|')

/** an absolute path to a private key that can be read, ~ expanded */
function readableKey(key: unknown, home: string): string | undefined {
  const file = String(key).replace(/^~(?=$|[\\/])/, home)
  try {
    if (!path.isAbsolute(file)) return undefined
    readPrivateKey(file)
    return file
  } catch {
    return undefined
  }
}

/** the fields the form takes; SSH and FTP get their default user */
function draftOf(entry: Entry, type: string, user: ImportUser): ImportDraft {
  const name = String(entry.name || entry.host || '')
    .trim()
    .slice(0, 200)
  const draft: ImportDraft = { name, host: String(entry.host || '').trim(), user: String(entry.user || '').trim() }
  if (type !== 'ssh') draft.type = type
  if (entry.port) draft.port = Number(entry.port)
  for (const key of ['security', 'url', 'region', 'bucket'] as const) if (entry[key]) draft[key] = entry[key]
  return type === 'ssh' ? withSshDefaults(draft, entry, user) : withFtpUser(draft, type)
}

/** SSH: the local user and port 22 by default, the private key when it can be read */
function withSshDefaults(draft: ImportDraft, entry: Entry, user: ImportUser): ImportDraft {
  draft.user ||= user.localUser
  draft.port ||= 22
  const key = entry.key ? readableKey(entry.key, user.home) : undefined
  return key ? { ...draft, key } : draft
}

function withFtpUser(draft: ImportDraft, type: string): ImportDraft {
  if (type === 'ftp') draft.user ||= 'anonymous'
  return draft
}

/** the host and port the server is reached at: those of its storage endpoint for the files-only types */
function reachedAt(draft: ImportDraft): { host: string; port: number | undefined } | null {
  try {
    const storage = storageFields(draft)
    return storage ? { host: storage.host, port: storage.port } : { host: draft.host, port: draft.port }
  } catch {
    return null
  }
}

const validEndpoint = (host: string, port: number | undefined): boolean =>
  !!host && !/[\s/@]/.test(host) && Number.isInteger(port) && (port as number) >= 1 && (port as number) <= 65535

/** jump hosts (OpenSSH ProxyJump) in dialing order, each one an SSH server; undefined when one is not valid */
function jumpsOf(entry: Entry, type: string, user: ImportUser): Normalized[] | undefined {
  if (type !== 'ssh' || !Array.isArray(entry.jumps) || !entry.jumps.length) return undefined
  const jumps = entry.jumps.map(jump =>
    normalize({ ...jump, type: 'ssh', group: '', pass: '', pw: 'none', jumps: undefined }, user),
  )
  return jumps.every(jump => jump !== null) ? jumps : undefined
}

export function normalize(entry: Entry, user: ImportUser): Normalized | null {
  const type = entry.type || 'ssh'
  const draft = draftOf(entry, type, user)
  const endpoint = reachedAt(draft)
  if (!endpoint || !validEndpoint(endpoint.host, endpoint.port)) return null
  if (!draft.name) draft.name = endpoint.host
  const jumps = jumpsOf(entry, type, user)
  return {
    data: draft,
    group: entry.group ? String(entry.group).trim().slice(0, 100) : '',
    pass: typeof entry.pass === 'string' && entry.pass ? entry.pass : '',
    pw: entry.pw || 'none',
    match: serverKey({ type, host: endpoint.host, port: endpoint.port, user: draft.user }),
    keyDropped: !!entry.key && !draft.key && type === 'ssh',
    ...(jumps ? { jumps } : {}),
  }
}

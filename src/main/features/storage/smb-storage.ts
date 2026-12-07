// SMB / CIFS shares through the operating system's own client (mount_smbfs on macOS, UNC paths and `net use` on
// Windows), then browsed like a local folder. The system client brings SMB 2/3, signing, encryption and NTLMv2 or
// Kerberos; no pure-JavaScript SMB client does that reliably without legacy OpenSSL algorithms.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { storageError, type Backend } from './backend'
import { local, type LocalBackend } from './local-storage'

const PREFIX = 'cyberdog-smb-'

export type Exec = (command: string, args: string[]) => Promise<string>

const run: Exec = (command, args) =>
  new Promise((resolve, reject) =>
    execFile(command, args, { timeout: 60000, windowsHide: true }, (error, out, err) => {
      if (!error) return resolve(out)
      const message = (err || out || error.message).trim().split('\n').pop() ?? ''
      reject(Object.assign(new Error(message), { code: error.code }))
    }),
  )

const enc = encodeURIComponent
const AUTH_FAILURE = /authentication|logon failure|password|access is denied|LOGON_FAILURE|error 1326|system error 5\b/i

const authFailure = (message: string) =>
  AUTH_FAILURE.test(message) ? storageError('Authentication failure: ' + message, 'EACCES') : null

export interface SmbConfig {
  host: string
  port?: number
  share: string
  domain?: string
  proxy?: unknown
  /** tests */
  platform?: string
  exec?: Exec
}

export interface SmbCredentials {
  user?: string
  secret?: string
}

const portPart = (port?: number) => (port && port !== 445 ? ':' + port : '')

/** the URL mount_smbfs understands: //[domain;]user:password@host[:port]/share */
export const mountUrl = ({ host, port, share, domain }: SmbConfig, { user, secret }: SmbCredentials): string =>
  `//${domain ? enc(domain) + ';' : ''}${enc(user || 'guest')}:${enc(secret || '')}@${host}${portPart(port)}/${enc(share)}`

/** the mount point of a share this user already mounted, from the `mount` listing: //user@host[:port]/share on /path */
async function findMount(exec: Exec, { host, port, share }: SmbConfig, { user }: SmbCredentials) {
  const out = await exec('mount', []).catch(() => '')
  const want = `//${(user || 'guest').toLowerCase()}@${host.toLowerCase()}${portPart(port)}/${share.toLowerCase()}`
  for (const m of out.matchAll(/^(\S+) on (.+) \(smbfs/gm))
    if (decodeURIComponent(m[1] ?? '').toLowerCase() === want) return m[2]
  return undefined
}

const FILE_METHODS = ['stat', 'list', 'mkdir', 'remove', 'move', 'put', 'putFile', 'get', 'putStream'] as const

class Smb {
  private mountPoint?: string
  private unc?: string
  be?: LocalBackend
  private readonly platform: string
  private readonly exec: Exec

  constructor(
    private readonly cfg: SmbConfig,
    private readonly creds: SmbCredentials,
  ) {
    this.platform = cfg.platform || process.platform
    this.exec = cfg.exec || run
  }

  async connect(): Promise<string> {
    if (this.platform === 'darwin') return this.mount()
    if (this.platform === 'win32') return this.netUse()
    throw new Error('SMB shares are supported on macOS and Windows')
  }

  private async mount(): Promise<string> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX))
    try {
      await this.exec('mount_smbfs', ['-o', 'nobrowse', mountUrl(this.cfg, this.creds), dir])
    } catch (error) {
      fs.rmdirSync(dir)
      const message = (error as Error).message
      // the same share is already mounted for this user (Finder, another tab): that mount is used and left in place
      const existing = /File exists/.test(message) && (await findMount(this.exec, this.cfg, this.creds))
      if (existing) return existing
      throw authFailure(message) || error
    }
    this.mountPoint = dir
    return dir
  }

  private async netUse(): Promise<string> {
    const { host, port, share, domain } = this.cfg
    if (port && port !== 445) throw new Error('Windows reaches SMB shares on port 445 only')
    this.unc = `\\\\${host}\\${share}`
    const { user, secret } = this.creds
    if (!user || !secret) return this.unc
    try {
      await this.exec('net', ['use', this.unc, secret, `/user:${domain ? domain + '\\' : ''}${user}`, '/persistent:no'])
    } catch (error) {
      throw authFailure((error as Error).message) || error
    }
    return this.unc
  }

  async close(): Promise<void> {
    this.be = undefined
    const dir = this.mountPoint
    this.mountPoint = undefined
    if (dir) {
      await this.exec('umount', [dir]).catch(() => this.exec('diskutil', ['unmount', 'force', dir]).catch(() => ''))
      try {
        fs.rmdirSync(dir)
      } catch {
        // still mounted
      }
    }
    const share = this.unc
    this.unc = undefined
    if (share) await this.exec('net', ['use', share, '/delete', '/y']).catch(() => '')
  }
}

export function smb(cfg: SmbConfig, creds: SmbCredentials): Backend {
  const state = new Smb(cfg, creds)
  const platform = cfg.platform || process.platform
  const delegate = Object.fromEntries(
    FILE_METHODS.map(m => [m, (...args: unknown[]) => (state.be?.[m] as (...a: unknown[]) => unknown)(...args)]),
  )
  return {
    ...(delegate as unknown as Omit<Backend, 'ping' | 'close'>),
    async ping() {
      const root = await state.connect()
      state.be = local({ root, platform, appleDouble: platform === 'darwin' })
      try {
        await state.be.ping()
      } catch (error) {
        await state.close()
        throw error
      }
    },
    close: () => state.close(),
  }
}

/** mounts left behind by a crash: unmounted and removed (macOS) */
export async function cleanupStaleMounts(exec: Exec = run): Promise<void> {
  if (process.platform !== 'darwin') return
  const mounts = await exec('mount', []).catch(() => '')
  for (const m of mounts.matchAll(new RegExp(`on (\\S*${PREFIX}\\S*) \\(smbfs`, 'g')))
    await exec('umount', [m[1] ?? '']).catch(() => '')
  for (const name of fs.readdirSync(os.tmpdir()).filter(n => n.startsWith(PREFIX))) {
    try {
      fs.rmdirSync(path.join(os.tmpdir(), name))
    } catch {
      // still mounted
    }
  }
}

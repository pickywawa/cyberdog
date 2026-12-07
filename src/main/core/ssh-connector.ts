// Opens SSH connections to saved servers: credentials (saved, from a vault, or the SSH agent), passphrases kept in
// memory, and the host key trusted on first use.
import fs from 'node:fs'
import { Client, utils as sshUtils } from 'ssh2'
import type { StoredServer } from '@shared/servers/types'
import type { SshClient } from './connections'
import type { ConnectionAuth, ConnectOptions, WorkspaceExtension } from './extension'
import type { Translate } from './i18n'
import { decryptSecret } from './secrets'

export const KEY_PASSPHRASE_REQUIRED = 'KEY_PASSPHRASE_REQUIRED'
/** ssh2's error for a key it reads but does not know (it is not a wrong passphrase) */
export const UNSUPPORTED_KEY_TYPE = /Unsupported (?:OpenSSH )?(?:private |public )?key type/i

const READY_TIMEOUT = 15000
const KEEPALIVE = 15000

interface ConnectorDeps {
  extension: () => WorkspaceExtension
  t: Translate
  /** saves the host key fingerprint learnt on the first connection */
  persistServers: () => void
  isMas: boolean
  isWin: boolean
  /** the user chose to forward the SSH agent to this server (Behaviour page of the server) */
  agentForward: (serverId: string | undefined) => boolean
}

/** A client that is still authenticating with credentials from a vault: closed when the vault locks. */
export interface PendingClient {
  client: Client
  server: StoredServer
}

export class SshConnector {
  /** passphrases typed by the user, by key file (or 'cloud:<server id>' for keys from a team) */
  readonly passphrases = new Map<string, string>()
  readonly pending = new Set<PendingClient>()

  constructor(private readonly deps: ConnectorDeps) {}

  /** The SSH agent of this computer (none in the sandboxed edition). */
  agent(auth: ConnectionAuth | null | undefined): string | undefined {
    if (auth || this.deps.isMas) return undefined
    return process.env.SSH_AUTH_SOCK || (this.deps.isWin ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined)
  }

  password(server: StoredServer, auth: ConnectionAuth | null | undefined): string | undefined {
    if (server.authMode === 'key') return undefined
    return auth?.password || decryptSecret(server.pass)
  }

  privateKey(server: StoredServer, auth: ConnectionAuth | null | undefined): string | Buffer | undefined {
    if (server.authMode === 'password') return undefined
    return auth?.privateKey || (server.key && fs.existsSync(server.key) ? fs.readFileSync(server.key) : undefined)
  }

  /** Credentials for the workspace extension (bastion hops). */
  async credentials(server: StoredServer) {
    const auth = await this.deps.extension().connectionAuth(server)
    return {
      password: server.authMode === 'key' ? undefined : (auth?.password ?? decryptSecret(server.pass)),
      privateKey:
        server.authMode === 'password'
          ? undefined
          : auth?.privateKey || (server.key ? fs.readFileSync(server.key) : undefined),
      passphrase: auth?.passphrase || (server.key ? this.passphrases.get(server.key) : undefined),
      agent: this.agent(auth),
      agentForward: this.forwardsAgent(server, auth),
    }
  }

  /** ssh -A: only with the agent of this computer, and only when asked for this server */
  forwardsAgent(server: StoredServer, auth: ConnectionAuth | null | undefined): boolean {
    return !!this.agent(auth) && this.deps.agentForward(server.id)
  }

  async connect(server: StoredServer, options: ConnectOptions = {}): Promise<SshClient> {
    const extension = this.deps.extension()
    if (server.networkAccess && server.networkAccess.mode !== 'direct') return extension.openConnection(server, options)
    const auth = await extension.connectionAuth(server)
    let pending: PendingClient | undefined
    try {
      return await new Promise<SshClient>((resolve, reject) => {
        const client = new Client()
        if (auth) {
          pending = { client, server }
          this.pending.add(pending)
          client.once('close', () => reject(new Error(auth.error || 'connection_closed')))
        }
        this.start(client, server, auth, { resolve, reject })
      })
    } finally {
      if (pending) this.pending.delete(pending)
      if (auth) Object.assign(auth, { password: '', privateKey: '', passphrase: '' })
    }
  }

  private start(
    client: Client,
    server: StoredServer,
    auth: ConnectionAuth | null | undefined,
    done: { resolve: (client: SshClient) => void; reject: (error: Error) => void },
  ): void {
    const privateKey = this.privateKey(server, auth)
    const passphrase = auth?.passphrase || (server.key ? this.passphrases.get(server.key) : undefined)
    const keyError = privateKey ? this.keyError(server, privateKey, passphrase, auth) : undefined
    if (keyError) return done.reject(keyError)
    const hostKey = { mismatch: false }
    const started = Date.now()
    client.on('ready', () => {
      Object.assign(client, { connectMs: Date.now() - started })
      done.resolve(client as unknown as SshClient)
    })
    client.on('error', error => done.reject(this.connectionError(error, hostKey.mismatch, auth)))
    // eslint-disable-next-line max-params -- ssh2's callback
    client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) =>
      finish(
        prompts.map(() => (server.authMode === 'key' ? '' : (auth?.password ?? decryptSecret(server.pass) ?? ''))),
      ),
    )
    client.connect({
      host: server.host,
      port: server.port,
      username: server.user,
      password: this.password(server, auth),
      privateKey,
      passphrase,
      agent: this.agent(auth),
      agentForward: this.forwardsAgent(server, auth),
      tryKeyboard: true,
      keepaliveInterval: KEEPALIVE,
      readyTimeout: READY_TIMEOUT,
      hostHash: 'sha256',
      hostVerifier: (fingerprint: string) => this.verifyHost(server, fingerprint, hostKey),
    } as Parameters<Client['connect']>[0])
  }

  /** Why a key cannot be read: a passphrase is needed, or the key is invalid. */
  private keyError(
    server: StoredServer,
    privateKey: string | Buffer,
    passphrase: string | undefined,
    auth: ConnectionAuth | null | undefined,
  ): Error | undefined {
    const parsed = sshUtils.parseKey(privateKey, passphrase)
    if (!(parsed instanceof Error)) return undefined
    if (auth) return new Error(auth.keyError || 'invalid_key')
    if (UNSUPPORTED_KEY_TYPE.test(parsed.message)) return new Error(this.deps.t('keys.unsupported_type'))
    if (!/encrypted|passphrase|decrypt|integrity check/i.test(parsed.message)) return parsed
    this.passphrases.delete(server.key || 'cloud:' + server.id)
    return new Error(KEY_PASSPHRASE_REQUIRED)
  }

  private connectionError(error: Error, mismatch: boolean, auth: ConnectionAuth | null | undefined): Error {
    if (mismatch) return new Error(this.deps.t('err.hostkey'))
    if (auth) return new Error(auth.error || 'connection_failed')
    return error
  }

  /** Trust on first use: the first fingerprint is saved, a different one later is refused. */
  private verifyHost(server: StoredServer, fingerprint: string, hostKey: { mismatch: boolean }): boolean {
    if (!server.fp) {
      server.fp = fingerprint
      try {
        const extension = this.deps.extension()
        if (extension.owns(server.id)) extension.saveCredentials(server, { fp: fingerprint })
        else this.deps.persistServers()
      } catch {
        hostKey.mismatch = true
        return false
      }
    }
    hostKey.mismatch = server.fp !== fingerprint
    return !hostKey.mismatch
  }
}

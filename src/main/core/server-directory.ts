// Every server the user can open: the local configuration and the workspace extension's (teams, vaults).
import type { PublicServer, StoredServer } from '@shared/servers/types'
import type { ConfigState } from './config-state'
import type { WorkspaceExtension } from './extension'
import type { Translate } from './i18n'
import { decryptSecret } from './secrets'

/** The fields copied as they are; anything else a server holds (secrets, extension data) stays in this process. */
const PUBLIC_FIELDS = [
  'id',
  'type',
  'url',
  'region',
  'bucket',
  'preset',
  'virtualHost',
  'security',
  'insecureTls',
  'proxyType',
  'proxyHost',
  'proxyPort',
  'proxyUser',
  'authMethod',
  'domain',
  'profile',
  'azureAuth',
  'tenant',
  'clientId',
  'name',
  'host',
  'port',
  'user',
  'key',
  'website',
  'tags',
  'downloadDir',
  'group',
  'teamId',
  'teamRole',
  'canEditServers',
  'personal',
  'networkAccess',
  'vaultId',
  'vaultName',
  'vaultProvider',
] as const satisfies readonly (keyof StoredServer)[]

/** What the interface may know about a server: flags instead of secrets. */
export function publicServer(s: StoredServer): PublicServer {
  const fields = Object.fromEntries(PUBLIC_FIELDS.map(key => [key, s[key]])) as Pick<
    StoredServer,
    (typeof PUBLIC_FIELDS)[number]
  >
  return {
    ...fields,
    hasPass: !!s.pass || !!s.hasPass,
    hasToken: !!s.token,
    hasProxyPass: !!s.proxyPass,
    authMode: s.authMode || (s.key ? 'key' : 'password'),
    hasSyncedCredential: !!s.hasSyncedCredential,
    hasStoredKey: !!s.keyData || !!s.hasStoredKey,
    loading: !!s.loading,
    favorite: !!s.favorite,
    itemId: s.vaultId ? s.itemId : undefined,
  }
}

export class ServerDirectory {
  extension!: WorkspaceExtension

  constructor(
    private readonly config: ConfigState,
    private readonly t: Translate,
  ) {}

  all(): StoredServer[] {
    return [...this.config.servers, ...this.extension.servers()]
  }

  list(): PublicServer[] {
    return this.all().map(publicServer)
  }

  find(id: string): StoredServer {
    const server = this.all().find(s => s.id === id)
    if (!server) throw new Error(this.t('err.server_not_found'))
    return server
  }

  /** The saved server, or the extension's resolved copy (credentials from a vault or a team). */
  async resolve(id: string): Promise<StoredServer> {
    return this.extension.owns(id) ? this.extension.resolveServer(id) : this.find(id)
  }

  /** The saved password of a server, decrypted. */
  password(server: StoredServer): string | undefined {
    return decryptSecret(server.pass)
  }
}

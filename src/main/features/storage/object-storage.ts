// The storage protocols (S3, Azure Blob and Files, WebDAV, FTP, SMB, cloud drives) opened from a saved server and
// exposed through the callback API of an ssh2 SFTP session (sftp-over.ts), so the file explorer, the transfers and the
// editing work unchanged.
import { awsCredentials, type AwsOptions } from './aws-credentials'
import { azure } from './azure'
import { entraToken, type DeviceCode, type EntraOptions } from './azure-credentials'
import { azureFiles } from './azure-files'
import type { AzureCredentials } from './azure-http'
import type { Backend } from './backend'
import * as drives from './cloud-drives'
import type { DriveConfig } from './drives/drive-client'
import { ftp } from './ftp-storage'
import { authorize, tokenSource, type Authorized, type Provider } from './oauth'
import { agentFor, type Proxy } from './proxy'
import { s3 } from './s3'
import { sftpOver, type SftpFacade } from './sftp-over'
import { smb } from './smb-storage'
import { dav } from './webdav'

export { partsOf } from './backend'
export { blocks, readAll, request, sha, val } from './http'
export { azure } from './azure'
export { azureFiles } from './azure-files'
export { presign, s3, sign } from './s3'
export { sftpOver } from './sftp-over'
export { dav, digestHeader, parseDigest } from './webdav'

/** the saved server record, as far as the storage protocols read it */
export interface StorageServer {
  type: string
  url?: string
  host?: string
  port?: number
  user?: string
  region?: string
  bucket?: string
  virtualHost?: boolean
  profile?: string
  azureAuth?: string
  tenant?: string
  clientId?: string
  security?: string
  insecureTls?: boolean
  authMethod?: string
  domain?: string
  proxyType?: string
  proxyHost?: string
  proxyPort?: number | string
  proxyUser?: string
}

export interface OpenExtra {
  /** the S3 session token, or the Google client secret */
  token?: string
  proxyPass?: string
  /** awsCredentials options (tests) */
  aws?: AwsOptions
  /** Entra ID sign-in */
  onDeviceCode?(code: DeviceCode): void
  azure?: Partial<EntraOptions>
  /** OAuth drives: the sign-in page, the refresh token to save, and overrides (tests) */
  openUrl?(url: string): unknown
  onRefreshToken?(token: string): void
  oauth?: Partial<Provider>
  drive?: DriveConfig
}

const DRIVES = ['dropbox', 'onedrive', 'gdrive']

function azureCreds(server: StorageServer, secret: string, extra: OpenExtra): AzureCredentials {
  if (server.azureAuth !== 'entra') return { account: server.user ?? '', secret }
  const options = {
    tenant: server.tenant,
    clientId: server.clientId,
    secret,
    onDeviceCode: extra.onDeviceCode,
    ...extra.azure,
  }
  return { account: server.user ?? '', tokenProvider: entraToken(options) }
}

function s3Backend(server: StorageServer, secret: string, extra: OpenExtra, proxy?: Proxy): Backend {
  const cfg = {
    ...{ url: server.url ?? '', region: server.region || 'us-east-1', bucket: server.bucket || '' },
    ...{ virtualHost: !!server.virtualHost, proxy },
  }
  const creds = server.profile
    ? awsCredentials(server.profile, extra.aws)
    : { accessKey: server.user ?? '', secret, token: extra.token }
  return s3(cfg, creds)
}

/** a cloud drive; the first connection signs in through the browser, then the refresh token is remembered */
async function driveBackend(server: StorageServer, secret: string, extra: OpenExtra, proxy?: Proxy): Promise<Backend> {
  const type = server.type as drives.DriveType
  const provider = drives.providerFor(server, extra.oauth)
  const built = drives.BUILT_IN[type]
  const app = { clientId: server.clientId || built.clientId, clientSecret: extra.token || built.clientSecret }
  const agent = agentFor({ proxy }, 'https:')
  let refresh = secret
  let first: Authorized | undefined
  if (!refresh) {
    if (!extra.openUrl) throw new Error('Authentication failure: sign-in required')
    first = await authorize(provider, app, url => void extra.openUrl?.(url), agent)
    refresh = first.refreshToken
    extra.onRefreshToken?.(refresh)
  }
  const token = tokenSource(provider, app, refresh, { onRefreshToken: extra.onRefreshToken, first, agent })
  return drives[type]({ proxy, ...extra.drive }, token)
}

type Factory = (server: StorageServer, secret: string, extra: OpenExtra, proxy?: Proxy) => Backend | Promise<Backend>

const azureConfig = (server: StorageServer, proxy?: Proxy) => ({
  url: server.url ?? '',
  container: server.bucket || '',
  proxy,
})

const FACTORIES: Record<string, Factory> = {
  s3: s3Backend,
  azure: (server, secret, extra, proxy) => azure(azureConfig(server, proxy), azureCreds(server, secret, extra)),
  azurefiles: (server, secret, extra, proxy) =>
    azureFiles(azureConfig(server, proxy), azureCreds(server, secret, extra)),
  ftp: ({ host = '', port, security, insecureTls, user = '' }, secret, _extra, proxy) =>
    ftp({ host, port, security, insecureTls, proxy }, { user, secret }),
  smb: ({ host = '', port, bucket, domain, user = '' }, secret, _extra, proxy) =>
    smb({ host, port, share: bucket || '', domain, proxy }, { user, secret }),
  dropbox: driveBackend,
  onedrive: driveBackend,
  gdrive: driveBackend,
}

/** WebDAV is the default */
const davBackend: Factory = ({ url = '', insecureTls, authMethod, user = '' }, secret, _extra, proxy) =>
  dav({ url, proxy, insecureTls, authMethod }, { user, secret })

export async function backendFor(server: StorageServer, secret: string, extra: OpenExtra, proxy?: Proxy) {
  const factory = Object.hasOwn(FACTORIES, server.type) ? FACTORIES[server.type] : undefined
  return (factory ?? davBackend)(server, secret, extra, proxy)
}

/** these sign in without a saved secret */
function isKeyless(server: StorageServer): boolean {
  if (server.type === 's3') return !!server.profile
  if (server.type === 'azure' || server.type === 'azurefiles') return server.azureAuth === 'entra'
  return DRIVES.includes(server.type)
}

function proxyOf(server: StorageServer, pass?: string): Proxy | undefined {
  if (!server.proxyType || server.proxyType === 'none') return undefined
  const { proxyType: type, proxyHost: host = '', proxyPort, proxyUser: user } = server
  return { type, host, port: Number(proxyPort), user, pass }
}

/** secret: the password, secret key, account key or refresh token of the server */
export async function open(server: StorageServer, secret: string, extra: OpenExtra = {}): Promise<SftpFacade> {
  if (!secret && !isKeyless(server)) throw new Error('Authentication failure: credentials required')
  const be = await backendFor(server, secret, extra, proxyOf(server, extra.proxyPass))
  await be.ping()
  return sftpOver(be)
}

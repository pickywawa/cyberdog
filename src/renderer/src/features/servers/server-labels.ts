// What the interface says about a server: its kind, its address, its color.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'

type ServerLike = Pick<PublicServer, 'type'> & Partial<PublicServer>

export const isShell = (server: ServerLike): boolean => !server.type || server.type === 'ssh'

/** S3 (presigned URL) and Azure (SAS) can hand out time-limited read links. */
export const canLink = (server: ServerLike): boolean =>
  server.type === 's3' || (server.type === 'azure' && server.azureAuth !== 'entra')

/** SSH, FTP (SITE CHMOD) and this computer (outside Windows) expose Unix permissions. */
export const hasPermissions = (server: ServerLike): boolean =>
  isShell(server) || server.type === 'ftp' || (server.type === 'local' && api.platform !== 'win32')

export const isDrive = (server: ServerLike): boolean => ['dropbox', 'onedrive', 'gdrive'].includes(server.type ?? '')

/** The files of this computer, shown in the local pane. */
export const LOCAL_PANE_SERVER = { id: 'local', type: 'local', name: 'Local' } as const

const withBucket = (server: ServerLike): string => `${server.user}${server.bucket ? '/' + server.bucket : ''}`

const TARGETS: Partial<Record<string, (server: ServerLike) => string>> = {
  local: () => t('ex.local_name'),
  s3: server => `S3 · ${server.bucket || server.host}`,
  webdav: server => `WebDAV · ${server.host}`,
  azure: server => `Azure · ${withBucket(server)}`,
  azurefiles: server => `Azure Files · ${withBucket(server)}`,
  ftp: server => `${server.security === 'none' ? 'FTP' : 'FTPS'} · ${server.user}@${server.host}`,
  smb: server => `SMB · ${server.host}/${server.bucket}`,
  dropbox: () => t('type.dropbox'),
  onedrive: () => t('type.onedrive'),
  gdrive: () => t('type.gdrive'),
}

/** Where the server points, as shown under its name and in dialogs. */
export function serverTarget(server: ServerLike): string {
  const target = TARGETS[server.type ?? 'ssh']
  return target ? target(server) : `${server.user}@${server.host}`
}

/** The line under the server's name in the list. */
export const serverAddress = (server: ServerLike): string =>
  isShell(server) ? `${server.user}@${server.host}${server.port !== 22 ? ':' + server.port : ''}` : serverTarget(server)

/** A stable hue from the name: the color of the server's tile. */
export const hue = (name: string): number =>
  Math.abs([...name].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7)) % 360

export function tileStyle(name: string): { background: string } {
  const h = hue(name)
  return { background: `linear-gradient(135deg, hsl(${h} 75% 58%), hsl(${(h + 45) % 360} 75% 48%))` }
}

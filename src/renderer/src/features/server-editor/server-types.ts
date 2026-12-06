// How the editor shows the server types: icons, the main types as cards, the others behind "Other".

export const SERVER_TYPE_ICONS: Record<string, string> = {
  ssh: 'terminal',
  ftp: 'transfer',
  s3: 'box',
  webdav: 'layers',
  smb: 'folder',
  azure: 'cloud',
  azurefiles: 'cloud',
  dropbox: 'cloud',
  onedrive: 'cloud',
  gdrive: 'cloud',
}

export const PRIMARY_SERVER_TYPES = ['ssh', 'ftp', 's3', 'webdav', 'smb']

export const SHORT_TYPE_LABELS: Record<string, string> = {
  ssh: 'SSH / SFTP',
  ftp: 'FTP / FTPS',
  s3: 'S3',
  webdav: 'WebDAV',
  smb: 'SMB',
}

/** The icon of an input of the editor, by the key it saves. */
export const SERVER_FIELD_ICONS: Record<string, string> = {
  name: 'server',
  group: 'folder',
  host: 'network',
  port: 'hash',
  user: 'user',
  pass: 'key',
  url: 'link',
  bucket: 'box',
  region: 'globe',
  domain: 'globe',
  profile: 'user',
  tenant: 'shield',
  clientId: 'key',
  token: 'key',
  preset: 'cloud',
  security: 'lock',
  azureAuth: 'shield',
  authMethod: 'shield',
  proxyType: 'network',
  proxyHost: 'network',
  proxyPort: 'hash',
  proxyUser: 'user',
  proxyPass: 'key',
  website: 'globe',
  tags: 'tag',
  downloadDir: 'download',
}

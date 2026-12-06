// The connection fields of the server types other than SSH. A field name is unique across types; `map` is the key
// sent to servers:save (default: the name); `when` shows a field only while another one has a value.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { whenMatches, type FormField, type SelectOption } from '../../ui/dialogs/form'

export const SERVER_TYPES: Array<readonly [string, string]> = [
  ['ssh', 'type.ssh'],
  ['ftp', 'type.ftp'],
  ['s3', 'type.s3'],
  ['azure', 'type.azure'],
  ['azurefiles', 'type.azurefiles'],
  ['webdav', 'type.webdav'],
]
const PROXIED = ['ftp', 's3', 'azure', 'azurefiles', 'webdav']
// <mas-omit> SMB and OAuth cloud drives (see build/mas/edition.js)
const DRIVES = ['dropbox', 'onedrive', 'gdrive']
SERVER_TYPES.splice(2, 0, ['smb', 'type.smb'])
SERVER_TYPES.push(...DRIVES.map(type => [type, 'type.' + type] as const))
PROXIED.push(...DRIVES)
// </mas-omit>

export const serverTypeOptions = (): SelectOption[] => SERVER_TYPES.map(([value, key]) => [value, t(key)])

export interface StorageField extends FormField {
  /** the key of the saved server */
  map?: string
  types: readonly string[]
}

type Server = Partial<PublicServer>
type Values = Record<string, unknown>

const ftpFields = (s: Server, secret: string): StorageField[] => [
  { name: 'ftphost', map: 'host', label: t('f.host'), value: s.host, placeholder: 'ftp.example.com', types: ['ftp'] },
  { name: 'ftpport', map: 'port', label: t('f.port'), value: s.port ?? '', placeholder: '21', types: ['ftp'] },
  {
    name: 'ftpsecurity',
    map: 'security',
    label: t('f.security'),
    type: 'select',
    value: s.security || 'explicit',
    options: [
      ['explicit', t('ftp.explicit')],
      ['implicit', t('ftp.implicit')],
      ['none', t('ftp.none')],
    ],
    types: ['ftp'],
  },
  {
    name: 'ftpinsecure',
    map: 'insecureTls',
    label: t('f.tls_insecure'),
    type: 'checkbox',
    value: !!s.insecureTls,
    types: ['ftp'],
  },
  { name: 'ftpuser', map: 'user', label: t('f.user'), value: s.user, placeholder: 'anonymous', types: ['ftp'] },
  { name: 'ftppass', map: 'pass', label: t('f.pass'), type: 'password', placeholder: secret, types: ['ftp'] },
]

// <mas-omit>
const smbFields = (s: Server, secret: string): StorageField[] => [
  { name: 'smbhost', map: 'host', label: t('f.host'), value: s.host, placeholder: 'nas.local', types: ['smb'] },
  { name: 'smbport', map: 'port', label: t('f.port'), value: s.port ?? '', placeholder: '445', types: ['smb'] },
  { name: 'smbshare', map: 'bucket', label: t('f.share'), value: s.bucket, placeholder: 'documents', types: ['smb'] },
  {
    name: 'smbdomain',
    map: 'domain',
    label: t('f.domain'),
    value: s.domain,
    placeholder: t('f.optional'),
    types: ['smb'],
  },
  { name: 'smbuser', map: 'user', label: t('f.user'), value: s.user, types: ['smb'] },
  { name: 'smbpass', map: 'pass', label: t('f.pass'), type: 'password', placeholder: secret, types: ['smb'] },
]
// </mas-omit>

const S3_PRESETS: SelectOption[] = [
  ['gcs', 'Google Cloud Storage'],
  ['b2', 'Backblaze B2'],
  ['wasabi', 'Wasabi'],
  ['do', 'DigitalOcean Spaces'],
  ['scaleway', 'Scaleway'],
]

const s3Fields = (s: Server, secret: string, keep: string): StorageField[] => [
  {
    name: 'preset',
    label: t('f.preset'),
    type: 'select',
    value: s.preset || '',
    options: [['', t('preset.aws')], ...S3_PRESETS],
    types: ['s3'],
  },
  {
    name: 's3url',
    map: 'url',
    label: t('f.url_s3'),
    value: s.url,
    placeholder: 'https://s3.eu-west-1.amazonaws.com',
    types: ['s3'],
  },
  { name: 'region', label: t('f.region'), value: s.region || '', placeholder: 'us-east-1', types: ['s3'] },
  { name: 's3bucket', map: 'bucket', label: t('f.bucket'), value: s.bucket, types: ['s3'] },
  { name: 'virtualHost', label: t('f.virtual_host'), type: 'checkbox', value: !!s.virtualHost, types: ['s3'] },
  { name: 's3user', map: 'user', label: t('f.access_key'), value: s.user, types: ['s3'] },
  { name: 's3pass', map: 'pass', label: t('f.secret_key'), type: 'password', placeholder: secret, types: ['s3'] },
  {
    name: 'token',
    label: t('f.session_token'),
    type: 'password',
    placeholder: s.hasToken ? keep : t('f.optional'),
    types: ['s3'],
  },
  { name: 'profile', label: t('f.aws_profile'), value: s.profile, placeholder: 'default', types: ['s3'] },
]

const AZURE = ['azure', 'azurefiles']

const azureFields = (s: Server, secret: string, keep: string): StorageField[] => [
  {
    name: 'azurl',
    map: 'url',
    label: t('f.url_azure'),
    value: s.url,
    placeholder: 'https://account.blob.core.windows.net',
    types: AZURE,
  },
  { name: 'azbucket', map: 'bucket', label: t('f.container'), value: s.bucket, types: ['azure'] },
  { name: 'afbucket', map: 'bucket', label: t('f.share'), value: s.bucket, types: ['azurefiles'] },
  {
    name: 'azauth',
    map: 'azureAuth',
    label: t('f.azure_auth'),
    type: 'select',
    value: s.azureAuth || 'key',
    options: [
      ['key', t('azure.auth_key')],
      ['entra', t('azure.auth_entra')],
    ],
    types: AZURE,
  },
  { name: 'azuser', map: 'user', label: t('f.account'), value: s.user, types: AZURE },
  {
    name: 'azpass',
    map: 'pass',
    label: t('f.account_key'),
    type: 'password',
    placeholder: secret,
    types: AZURE,
    when: ['azauth', 'key'],
  },
  {
    name: 'tenant',
    label: t('f.tenant'),
    value: s.tenant,
    placeholder: t('f.tenant_ph'),
    types: AZURE,
    when: ['azauth', 'entra'],
  },
  {
    name: 'clientId',
    label: t('f.client_id'),
    value: s.clientId,
    placeholder: t('f.client_id_ph'),
    types: AZURE,
    when: ['azauth', 'entra'],
  },
  {
    name: 'azsecret',
    map: 'pass',
    label: t('f.client_secret'),
    type: 'password',
    placeholder: s.hasPass ? keep : t('f.optional'),
    types: AZURE,
    when: ['azauth', 'entra'],
  },
]

const webdavFields = (s: Server, secret: string): StorageField[] => [
  {
    name: 'davurl',
    map: 'url',
    label: t('f.url_dav'),
    value: s.url,
    placeholder: 'https://cloud.example.com/remote.php/dav/files/me',
    types: ['webdav'],
  },
  {
    name: 'davauth',
    map: 'authMethod',
    label: t('f.dav_auth'),
    type: 'select',
    value: s.authMethod || 'auto',
    options: [
      ['auto', t('webdav.auth_auto')],
      ['basic', 'Basic'],
      ['digest', 'Digest'],
      ['bearer', t('webdav.auth_bearer')],
    ],
    types: ['webdav'],
  },
  {
    name: 'davuser',
    map: 'user',
    label: t('f.user'),
    value: s.user,
    types: ['webdav'],
    when: ['davauth', ['auto', 'basic', 'digest']],
  },
  {
    name: 'davpass',
    map: 'pass',
    label: t('f.pass_or_token'),
    type: 'password',
    placeholder: secret,
    types: ['webdav'],
  },
  {
    name: 'davinsecure',
    map: 'insecureTls',
    label: t('f.tls_insecure'),
    type: 'checkbox',
    value: !!s.insecureTls,
    types: ['webdav'],
  },
]

// <mas-omit>
const driveFields = (s: Server, keep: string): StorageField[] => [
  {
    name: 'drvclient',
    map: 'clientId',
    label: t('f.app_id'),
    value: s.clientId,
    placeholder: t('f.app_id_ph'),
    types: DRIVES,
  },
  {
    name: 'drvtenant',
    map: 'tenant',
    label: t('f.tenant'),
    value: s.tenant,
    placeholder: 'common',
    types: ['onedrive'],
  },
  {
    name: 'gsecret',
    map: 'token',
    label: t('f.client_secret'),
    type: 'password',
    placeholder: s.hasToken ? keep : t('f.optional'),
    types: ['gdrive'],
  },
  { name: 'drvreset', map: 'resetAuth', label: t('f.reset_auth'), type: 'checkbox', value: false, types: DRIVES },
]
// </mas-omit>

/** network: reached through an HTTP (CONNECT) or SOCKS5 proxy */
const proxyFields = (s: Server, keep: string): StorageField[] => {
  const viaProxy = ['proxyType', ['http', 'socks5']] as const
  const proxied = { types: PROXIED, when: viaProxy, tab: 'options' }
  return [
    {
      name: 'proxyType',
      label: t('f.proxy'),
      type: 'select',
      value: s.proxyType || 'none',
      options: [
        ['none', t('proxy.none')],
        ['http', 'HTTP (CONNECT)'],
        ['socks5', 'SOCKS5'],
      ],
      types: PROXIED,
      tab: 'options',
    },
    { name: 'proxyHost', label: t('f.proxy_host'), value: s.proxyHost, placeholder: 'proxy.example.com', ...proxied },
    { name: 'proxyPort', label: t('f.proxy_port'), value: s.proxyPort ?? '', placeholder: '8080', ...proxied },
    { name: 'proxyUser', label: t('f.proxy_user'), value: s.proxyUser, placeholder: t('f.optional'), ...proxied },
    {
      name: 'proxyPass',
      label: t('f.proxy_pass'),
      type: 'password',
      placeholder: s.hasProxyPass ? keep : t('f.optional'),
      ...proxied,
    },
  ]
}

/** s: the server edited (or the model of a duplicate); keep: the placeholder of a secret already saved. */
export function storageFields(s: Server, keep: string): StorageField[] {
  const secret = s.hasPass ? keep : ''
  return [
    ...ftpFields(s, secret),
    // <mas-omit>
    ...smbFields(s, secret),
    // </mas-omit>
    ...s3Fields(s, secret, keep),
    ...azureFields(s, secret, keep),
    ...webdavFields(s, secret),
    // <mas-omit>
    ...driveFields(s, keep),
    // </mas-omit>
    ...proxyFields(s, keep),
  ]
}

/** Is this field shown, given the values of the form (its type and the controlling field)? */
export const storageFieldShown = (field: StorageField, values: Values): boolean =>
  field.types.includes(String(values.type)) && (!field.when || whenMatches(field.when, values[field.when[0]]))

/** values by field name (the SSH ones included) -> the payload of servers:save */
export function storagePayload(values: Values, fields: StorageField[]): Values {
  const out = { ...values }
  for (const field of fields) Reflect.deleteProperty(out, field.name)
  if (values.type !== 'ssh') for (const key of ['host', 'port', 'user', 'pass']) Reflect.deleteProperty(out, key)
  for (const field of fields) if (storageFieldShown(field, values)) out[field.map ?? field.name] = values[field.name]
  return out
}

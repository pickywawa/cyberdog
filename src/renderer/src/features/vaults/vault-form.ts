// The form of a vault connector, field by field for each provider: the address and options of the vault, and the
// token (kept only when "remember" is ticked) or the command-line tool that reads it.
import type { Translate } from '../../i18n'
import type { FormField } from '../../ui/dialogs/form'
import { VAULT_PROVIDERS, type VaultProvider } from './vault-providers'

export interface VaultConnector {
  id: string
  provider: VaultProvider
  name: string
  locked?: boolean
  hasSavedToken?: boolean
  mapping?: Record<string, string>
  [field: string]: unknown
}

/** an entry of a vault, before it is pinned as a server */
export interface VaultItem {
  id: string
  name?: string
}

interface FieldSpec {
  name: string
  /** i18n key */
  label: string
  type?: 'password' | 'checkbox'
  placeholder?: string
  /** the value of a new connector */
  initial?: string
  /** a password the connector may already keep: leaving it empty keeps it */
  saved?: boolean
}

const url = (placeholder = 'https://vault.example.com'): FieldSpec => ({ name: 'url', label: 'vault.url', placeholder })
const token = (label: string, saved = false): FieldSpec => ({ name: 'token', label, type: 'password', saved })
const remember: FieldSpec = { name: 'rememberToken', label: 'vault.remember', type: 'checkbox' }
const cli = (placeholder: string): FieldSpec => ({ name: 'cliPath', label: 'vault.cli_path', placeholder })

const PROVIDER_FIELDS: Record<VaultProvider, FieldSpec[]> = {
  hashicorp: [
    url(),
    { name: 'mount', label: 'vault.mount', initial: 'secret' },
    { name: 'prefix', label: 'vault.prefix', placeholder: 'servers/production' },
    { name: 'namespace', label: 'vault.namespace' },
    token('vault.token', true),
    remember,
  ],
  teampass: [url(), { name: 'folderIds', label: 'vault.folder_ids', placeholder: '1,2' }, token('vault.jwt')],
  manageengine: [url(), { name: 'orgName', label: 'vault.organization' }, token('vault.api_token', true), remember],
  devolutions: [
    url('https://server.example.com/dvls'),
    { name: 'applicationKey', label: 'vault.application_key' },
    { name: 'remoteVaultId', label: 'vault.remote_vault_id' },
    token('vault.application_secret', true),
    remember,
  ],
  azure: [
    { name: 'azureVault', label: 'vault.azure_vault', placeholder: 'my-company-vault' },
    token('vault.azure_token'),
  ],
  onepassword: [
    cli('/opt/homebrew/bin/op'),
    { name: 'account', label: 'vault.account' },
    { name: 'vault', label: 'vault.filter' },
  ],
  aws: [
    cli('/usr/local/bin/aws'),
    { name: 'awsProfile', label: 'vault.aws_profile' },
    { name: 'region', label: 'vault.aws_region', initial: 'eu-west-1' },
    { name: 'prefix', label: 'vault.prefix' },
  ],
  keeper: [cli('/usr/local/bin/ksm'), { name: 'cliProfile', label: 'vault.cli_profile' }],
  rdm: [
    cli('C:\\Program Files\\PowerShell\\7\\pwsh.exe'),
    { name: 'dataSourceId', label: 'vault.data_source_id' },
    { name: 'remoteVaultId', label: 'vault.remote_vault_id' },
  ],
  bitwarden: [cli('/usr/local/bin/bw'), { name: 'search', label: 'vault.search_filter' }, token('vault.session')],
}

function fieldOf(spec: FieldSpec, existing: VaultConnector | null, t: Translate): FormField {
  const label = t(spec.label)
  if (spec.type === 'checkbox') return { name: spec.name, label, type: 'checkbox', value: !!existing?.hasSavedToken }
  if (spec.type === 'password') {
    const kept = spec.saved && existing?.hasSavedToken
    return { name: spec.name, label, type: 'password', placeholder: kept ? t('vault.keep_token') : '' }
  }
  const current = existing?.[spec.name]
  const value = typeof current === 'string' && current ? current : (spec.initial ?? '')
  return { name: spec.name, label, value, placeholder: spec.placeholder }
}

/** the fields of the connector form: its name, then those of the provider */
export function connectorFields(provider: VaultProvider, existing: VaultConnector | null, t: Translate): FormField[] {
  return [
    { name: 'name', label: t('f.name'), value: existing?.name || VAULT_PROVIDERS[provider] },
    ...PROVIDER_FIELDS[provider].map(spec => fieldOf(spec, existing, t)),
  ]
}

const UNLOCK_LABELS: Partial<Record<VaultProvider, string>> = {
  hashicorp: 'vault.token',
  azure: 'vault.azure_token',
  teampass: 'vault.jwt',
  devolutions: 'vault.application_secret',
  manageengine: 'vault.api_token',
  bitwarden: 'vault.session',
}

/** the token asked to unlock the vault (i18n key); none for the vaults read by a signed-in command-line tool */
export const unlockLabel = (provider: VaultProvider): string | undefined => UNLOCK_LABELS[provider]

export const MAPPED_FIELDS = ['host', 'user', 'port', 'password', 'privateKey', 'passphrase'] as const

/** which field of a vault entry gives the host, the user, the port and the secrets */
export const mappingFields = (connector: VaultConnector, t: Translate): FormField[] =>
  MAPPED_FIELDS.map(name => ({ name, label: t('vault.field.' + name), value: connector.mapping?.[name] ?? '' }))

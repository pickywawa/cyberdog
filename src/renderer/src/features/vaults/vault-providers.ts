// The secret vaults Cyberdog reads servers from, with their logos.
import aws from '../../assets/vaults/aws.ico'
import azure from '../../assets/vaults/azure.ico'
import bitwarden from '../../assets/vaults/bitwarden.ico'
import devolutions from '../../assets/vaults/devolutions.ico'
import hashicorp from '../../assets/vaults/hashicorp.ico'
import keeper from '../../assets/vaults/keeper.ico'
import manageengine from '../../assets/vaults/manageengine.ico'
import onepassword from '../../assets/vaults/onepassword.ico'
import rdm from '../../assets/vaults/rdm.ico'
import teampass from '../../assets/vaults/teampass.png'

export const VAULT_PROVIDERS = {
  onepassword: '1Password',
  bitwarden: 'Bitwarden / Vaultwarden',
  hashicorp: 'HashiCorp Vault · KV v2',
  aws: 'AWS Secrets Manager',
  azure: 'Azure Key Vault',
  teampass: 'TeamPass',
  keeper: 'KeeperPAM / Secrets Manager',
  manageengine: 'ManageEngine Password Manager Pro',
  devolutions: 'Devolutions Server',
  rdm: 'Remote Desktop Manager',
} as const

export type VaultProvider = keyof typeof VAULT_PROVIDERS

const LOGOS: Record<VaultProvider, string> = {
  onepassword,
  bitwarden,
  hashicorp,
  aws,
  azure,
  teampass,
  keeper,
  manageengine,
  devolutions,
  rdm,
}

export const vaultLogo = (provider: string | undefined): string | undefined =>
  provider && provider in LOGOS ? LOGOS[provider as VaultProvider] : undefined

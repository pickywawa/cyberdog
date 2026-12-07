// How each vault's command-line tool is called: its environment (the token of the connector, nothing left behind)
// and the options that keep it from prompting or paging.
import * as paths from '../../../core/paths'
import { cleanEnv } from './vault-cli'
import type { Connector } from './vault-types'
import { fail } from './vault-values'

export interface Invocation {
  args: string[]
  env: NodeJS.ProcessEnv
}

export interface CommandDeps {
  /** the token of a connector; throws when it is locked */
  credential(c: Connector): string
  platform: NodeJS.Platform
}

function keeper(c: Connector, args: string[], env: NodeJS.ProcessEnv): string[] {
  delete env.KSM_TOKEN
  delete env.KSM_CONFIG
  return ['--no-cache', '--no-color', ...(c.cliProfile ? ['--profile-name', c.cliProfile] : []), ...args]
}

/** Remote Desktop Manager is read through a PowerShell script shipped with the app */
function rdm(c: Connector, args: string[], env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32') fail('windows_only')
  const [operation, itemId] = args
  const request = { operation, itemId, dataSourceId: c.dataSourceId, vaultId: c.remoteVaultId }
  env.CYBERDOG_RDM_REQUEST = JSON.stringify(request)
  return ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', paths.unpackedResource('rdm-reader.ps1')]
}

function aws(c: Connector, args: string[], env: NodeJS.ProcessEnv): string[] {
  env.AWS_PAGER = ''
  env.AWS_CLI_AUTO_PROMPT = 'off'
  delete env.AWS_ENDPOINT_URL
  delete env.AWS_ENDPOINT_URL_SECRETS_MANAGER
  const profile = c.awsProfile ? ['--profile', c.awsProfile] : []
  return [...args, '--output', 'json', '--no-cli-pager', '--region', c.region ?? '', ...profile]
}

function onePassword(c: Connector, args: string[], env: NodeJS.ProcessEnv): string[] {
  env.OP_BIOMETRIC_UNLOCK_ENABLED = 'true'
  env.OP_CACHE = 'false'
  return c.account ? [...args, '--account', c.account] : args
}

/** the arguments and environment of a call to the connector's tool */
export function invocation(d: CommandDeps, c: Connector, args: string[]): Invocation {
  const env = cleanEnv()
  // every tool but Bitwarden checks the connector is not locked; Bitwarden needs its session token
  if (c.provider === 'bitwarden') {
    env.BW_SESSION = d.credential(c)
    if (!env.BW_SESSION) fail('locked')
    return { args: [...args, '--nointeraction'], env }
  }
  d.credential(c)
  if (c.provider === 'keeper') return { args: keeper(c, args, env), env }
  if (c.provider === 'rdm') return { args: rdm(c, args, env, d.platform), env }
  if (c.provider === 'aws') return { args: aws(c, args, env), env }
  return { args: onePassword(c, args, env), env }
}

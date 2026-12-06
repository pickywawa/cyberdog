// The docker command of a server, run directly or with sudo when the user is not in the docker group.
import type { Connection, SshClient } from '../../core/connections'
import type { Translate } from '../../core/i18n'
import { sudoOf } from '../../core/privilege'
import { exec, quote, type ExecResult } from '../../core/shell'

export type Shell = Connection & { client: SshClient }

/** A container or image name or id. */
export const DOCKER_ID = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$/

/** docker directly; on "permission denied" (not in the docker group) again with sudo, remembered for the connection. */
export async function docker(
  connection: Shell,
  t: Translate,
  args: string[],
  { timeout = 30000, bin = 'docker' } = {},
): Promise<ExecResult> {
  const run = (sudo: boolean) => {
    const privilege = sudo ? sudoOf(connection) : undefined
    const prefix = privilege ? privilege.prefix + ' ' : ''
    return exec(connection.client, `${prefix}${bin} ${args.map(quote).join(' ')}`, { timeout, input: privilege?.input })
  }
  let result = await run(!!connection.dockerSudo)
  if (!connection.dockerSudo && result.code !== 0 && /permission denied/i.test(result.out)) {
    connection.dockerSudo = true
    result = await run(true)
  }
  if (result.code === 127 || /docker: (command )?not found/i.test(result.out)) throw new Error(t('docker.unavailable'))
  return result
}

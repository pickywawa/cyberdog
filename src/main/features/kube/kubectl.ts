// kubectl on the server (kubectl, k3s or microk8s): the first one found is kept for the connection; an unreadable
// kubeconfig (k3s, microk8s) switches to sudo, as Docker does.
import * as kubeModel from '../../../shared/kube/kube'
import type { Connection, SshClient } from '../../core/connections'
import type { Translate } from '../../core/i18n'
import { sudoOf } from '../../core/privilege'
import { exec, quote, type ExecResult } from '../../core/shell'

export type Shell = Connection & { client: SshClient }

const FIND_KUBECTL =
  'for b in kubectl k3s microk8s; do command -v "$b" >/dev/null 2>&1 && { echo "$b"; exit 0; }; done; ' +
  'for b in /snap/bin/microk8s /usr/local/bin/k3s; do [ -x "$b" ] && { echo "$b"; exit 0; }; done; exit 1'

export async function kubeBin(connection: Shell, t: Translate): Promise<string> {
  if (connection.kubeBin) return connection.kubeBin
  const result = await exec(connection.client, FIND_KUBECTL)
  const found = result.code === 0 ? result.out.trim().split('\n').pop() : ''
  if (!found) throw new Error(t('kube.err.missing'))
  connection.kubeBin = found.endsWith('kubectl') ? found : found + ' kubectl'
  return connection.kubeBin
}

export async function kubectl(
  connection: Shell,
  t: Translate,
  args: string[],
  { timeout = 30000, max = 2e6 } = {},
): Promise<ExecResult> {
  const bin = await kubeBin(connection, t)
  const run = (sudo: boolean) => {
    const privilege = sudo ? sudoOf(connection) : undefined
    const prefix = privilege ? privilege.prefix + ' ' : ''
    return exec(connection.client, `${prefix}${bin} ${args.map(quote).join(' ')}`, {
      timeout,
      max,
      input: privilege?.input,
    })
  }
  let result = await run(!!connection.kubeSudo)
  if (!connection.kubeSudo && result.code !== 0 && kubeModel.errorKind(result.out) === 'permission') {
    const again = await run(true)
    if (again.code === 0 || kubeModel.errorKind(again.out) !== 'permission') {
      connection.kubeSudo = true
      result = again
    }
  }
  return result
}

/** kubectl's warnings (W0101 …) are left out of the message. */
export function kubeError(result: ExecResult, t: Translate): Error {
  const kind = kubeModel.errorKind(result.out)
  if (kind) return new Error(t('kube.err.' + kind))
  const lines = result.out
    .trim()
    .split('\n')
    .filter(line => !/^W\d{4} /.test(line))
  return new Error(lines.slice(-3).join(' ') || `exit ${result.code}`)
}

/** stdout and stderr are mixed: the JSON document is what starts with { at the start of a line. */
export function kubeJson(out: string): unknown {
  const start = out.search(/^\{/m)
  const end = out.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('kubectl: no JSON')
  return JSON.parse(out.slice(start, end + 1))
}

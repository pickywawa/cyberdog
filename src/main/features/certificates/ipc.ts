// TLS certificates found on a server, and their renewal with certbot.
import type { CertificateScan } from '@shared/ops/types'
import type { AppContext } from '../../core/app-context'
import type { Connection, SshClient } from '../../core/connections'
import { handle } from '../../core/ipc'
import { sudoOf } from '../../core/privilege'
import { exec, quote } from '../../core/shell'
import * as certificateTools from './certificates'

const MAX_OUTPUT = 2e6

function run(connection: Connection & { client: SshClient }, script: string, sudo: boolean, timeout = 60000) {
  const privilege = sudo ? sudoOf(connection) : undefined
  const prefix = privilege ? privilege.prefix + ' ' : ''
  return exec(connection.client, `${prefix}sh -c ${quote(script)}`, {
    input: privilege?.input,
    timeout,
    max: MAX_OUTPUT,
  })
}

export function registerCertificates(ctx: AppContext): void {
  const { connections, t } = ctx
  handle('cert:scan', async (connId, options = {}) => {
    const connection = connections.shell(connId)
    const result = await run(connection, certificateTools.scanScript(options.directory || ''), options.sudo === true)
    if (result.code !== 0) throw new Error(result.out || 'Certificate scan failed')
    if (result.out.length >= MAX_OUTPUT) throw new Error('Certificate scan exceeds size limit')
    connection.certificates = certificateTools.parseScan(result.out) as CertificateScan
    return connection.certificates
  })
  // only a certificate of the last scan, managed by certbot
  handle('cert:renew', async (connId, fingerprint, sudo = false) => {
    const connection = connections.shell(connId)
    const scan = connection.certificates
    const certificate = scan?.certificates.find(c => c.fingerprint === fingerprint)
    if (!scan?.certbot || !certificate?.certName) throw new Error(t('cert.unsupported'))
    const result = await run(connection, certificateTools.renewScript(certificate.certName), sudo === true, 180000)
    if (result.code !== 0) throw new Error(result.out || 'Certificate renewal failed')
    return { out: result.out }
  })
}

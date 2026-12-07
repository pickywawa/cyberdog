// Server health (load, memory, disks…) and its systemd services.
import type { HealthReport } from '@shared/ops/types'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { sudoOf } from '../../core/privilege'
import { asRoot, exec, lastLines, quote, type CommandClient } from '../../core/shell'
import * as health from './health'
import * as packages from './packages'

async function healthOf(client: CommandClient, connectMs: number | undefined): Promise<HealthReport> {
  const started = Date.now()
  await exec(client, 'true', { timeout: 10000 })
  const latencyMs = Date.now() - started
  const result = await exec(client, 'sh -s', { input: health.HEALTH_SCRIPT })
  return { ...health.parseHealth(result.out), latencyMs, connectMs, ts: Date.now() } as HealthReport
}

export function registerHealth(ctx: AppContext): void {
  const { connections, t } = ctx
  handle('health:check', connId => {
    const connection = connections.shell(connId)
    return healthOf(connection.client, connection.connectMs)
  })
  handle('svc:list', async connId => {
    const list = health.parseServices((await exec(connections.shell(connId).client, health.SERVICES_CMD)).out)
    if (!list.length) throw new Error(t('svc.unavailable'))
    return list
  })
  handle('pkg:check', async connId => {
    const result = await exec(connections.shell(connId).client, 'sh -s', {
      input: packages.PACKAGES_SCRIPT,
      timeout: 180000,
    })
    if (result.code === 124) throw new Error(t('pkg.timeout'))
    return packages.parsePackages(result.out)
  })
  handle('pkg:upgrade', async (connId, manager) => {
    if (!packages.PACKAGE_MANAGERS.includes(manager)) throw new Error('invalid')
    const connection = connections.shell(connId)
    const sudo = sudoOf(connection)
    const command = asRoot(`sh -c ${quote(packages.UPGRADE_SCRIPTS[manager])}`, sudo)
    const result = await exec(connection.client, command, { input: sudo.input, timeout: 3600000 })
    if (result.code !== 0) throw new Error(lastLines(result.out) || `exit ${result.code}`)
  })
  handle('svc:action', async (connId, unit, action) => {
    if (!health.UNIT_RE.test(unit) || !health.SVC_ACTIONS.includes(action)) throw new Error('invalid')
    const connection = connections.shell(connId)
    const sudo = sudoOf(connection)
    const result = await exec(connection.client, asRoot(`systemctl ${action} ${quote(unit)}`, sudo), {
      input: sudo.input,
      timeout: 60000,
    })
    if (result.code !== 0) throw new Error(lastLines(result.out) || `exit ${result.code}`)
  })
}

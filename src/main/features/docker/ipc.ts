// Docker on the server: containers, images, their details and actions, Compose services recreated.
import type { DockerContainer, DockerImage } from '@shared/ops/types'
import type { AppContext } from '../../core/app-context'
import type { Translate } from '../../core/i18n'
import { handle } from '../../core/ipc'
import { lastLines, type ExecResult } from '../../core/shell'
import { docker, DOCKER_ID, type Shell } from './docker-cli'
import * as dockerFormat from './docker'

type Json = Record<string, string | undefined>

const ACTIONS = ['start', 'stop', 'restart', 'pause', 'unpause']
const COMPOSE_TIMEOUT = 300000

const succeeded = (result: ExecResult): ExecResult => {
  if (result.code !== 0) throw new Error(lastLines(result.out, 2))
  return result
}

const jsonLines = (out: string): Json[] =>
  out
    .split('\n')
    .map(line => {
      try {
        return JSON.parse(line) as Json
      } catch {
        return null
      }
    })
    .filter((item): item is Json => !!item)

async function containers(connection: Shell, t: Translate): Promise<DockerContainer[]> {
  const [ps, stats] = await Promise.all([
    docker(connection, t, ['ps', '-a', '--format', '{{json .}}']),
    docker(connection, t, ['stats', '--no-stream', '--format', '{{json .}}']),
  ])
  succeeded(ps)
  const usage = new Map(jsonLines(stats.out).map(s => [s.ID ?? s.Container, s]))
  return jsonLines(ps.out).map(p => {
    const s = usage.get(p.ID)
    return {
      id: p.ID,
      name: p.Names,
      image: p.Image,
      state: p.State,
      status: p.Status,
      ports: p.Ports,
      compose: /(^|,)com\.docker\.compose\.service=/.test(p.Labels || ''),
      sudo: !!connection.dockerSudo,
      cpu: s ? parseFloat(s.CPUPerc ?? '') : null,
      mem: s ? parseFloat(s.MemPerc ?? '') : null,
      memUsage: s?.MemUsage,
    } as DockerContainer
  })
}

/** docker compose up -d --force-recreate --no-deps <service>, from the labels Compose put on the container. */
async function recreate(connection: Shell, t: Translate, target: string): Promise<void> {
  const inspected = succeeded(await docker(connection, t, ['inspect', '--format', '{{json .Config.Labels}}', target]))
  const labels = (JSON.parse(inspected.out.trim() || '{}') || {}) as Json
  const service = labels['com.docker.compose.service']
  if (!service) throw new Error(t('docker.not_compose'))
  const project = labels['com.docker.compose.project']
  const dir = labels['com.docker.compose.project.working_dir']
  const files = (labels['com.docker.compose.project.config_files'] || '').split(',').filter(Boolean)
  const args = [
    ...(project ? ['-p', project] : []),
    ...(dir ? ['--project-directory', dir] : []),
    ...files.flatMap(f => ['-f', f]),
    ...['up', '-d', '--force-recreate', '--no-deps', service],
  ]
  let result = await docker(connection, t, ['compose', ...args], { timeout: COMPOSE_TIMEOUT })
  // Compose v1 (the docker-compose binary) when the "docker compose" plugin is missing
  if (result.code !== 0 && /is not a docker command|unknown command|unknown shorthand flag/i.test(result.out))
    result = await docker(connection, t, args, { timeout: COMPOSE_TIMEOUT, bin: 'docker-compose' })
  succeeded(result)
}

export function registerDocker(ctx: AppContext): void {
  const { t } = ctx
  const shell = (connId: string) => ctx.connections.shell(connId)
  handle('docker:list', connId => containers(shell(connId), t))
  handle('docker:images', async connId => {
    const result = succeeded(await docker(shell(connId), t, ['images', '--format', '{{json .}}']))
    return jsonLines(result.out).map(
      i => ({ id: i.ID, repo: i.Repository, tag: i.Tag, size: i.Size, created: i.CreatedSince }) as DockerImage,
    )
  })
  handle('docker:inspect', async (connId, kind, target) => {
    if (!DOCKER_ID.test(target) || !['image', 'container'].includes(kind)) throw new Error('invalid')
    const args = kind === 'image' ? ['image', 'inspect', target] : ['inspect', target]
    const json: unknown = JSON.parse(succeeded(await docker(shell(connId), t, args)).out)
    return { rows: dockerFormat.summarize(kind, json), raw: JSON.stringify(json, null, 2).slice(0, 200000) }
  })
  handle('docker:action', async (connId, target, action) => {
    if (!DOCKER_ID.test(target) || !ACTIONS.includes(action)) throw new Error('invalid')
    succeeded(await docker(shell(connId), t, [action, target], { timeout: 90000 }))
  })
  handle('docker:recreate', (connId, target) => {
    if (!DOCKER_ID.test(target)) throw new Error('invalid')
    return recreate(shell(connId), t, target)
  })
}

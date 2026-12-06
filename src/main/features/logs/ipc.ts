// Live logs (journalctl, a file, a Docker container, a Kubernetes pod) and the favorite searches.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { LogFavorite, LogLine, LogSpec } from '@shared/ops/types'
import kubeModel from '../../../shared/kube/kube'
import * as logFormat from '../../../shared/logs/logs'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { sudoOf } from '../../core/privilege'
import { quote, type CommandStream } from '../../core/shell'
import { DOCKER_ID } from '../docker/docker-cli'
import { kubeBin, type Shell } from '../kube/kubectl'

const UNIT_NAME = /^[\w@:.\\-]+$/
const TAIL = '300'
/** lines are sent in batches, at most every FLUSH_MS, the last MAX_BATCH of them */
const FLUSH_MS = 120
const MAX_BATCH = 2000

type Spec = LogSpec & { kind: string; pid?: number; unit?: string; path?: string; id?: string; sudo?: boolean }

function journalArgs(spec: Spec): string[] {
  if (spec.pid != null && (!Number.isSafeInteger(spec.pid) || spec.pid <= 0)) throw new Error('invalid pid')
  if (spec.unit && !UNIT_NAME.test(spec.unit)) throw new Error('invalid unit')
  const unit = spec.unit ? ['-u', spec.unit] : []
  const pid = spec.pid ? ['_PID=' + spec.pid] : []
  return ['journalctl', '-f', '-n', TAIL, '-o', 'json', '--no-pager', ...unit, ...pid]
}

function commandOf(spec: Spec): string[] {
  if (spec.kind === 'journal') return journalArgs(spec)
  if (spec.kind === 'file') {
    if (typeof spec.path !== 'string' || !spec.path.startsWith('/')) throw new Error('invalid path')
    return ['tail', '-n', TAIL, '-F', spec.path]
  }
  if (spec.kind === 'docker') {
    if (!DOCKER_ID.test(spec.id ?? '')) throw new Error('invalid id')
    return ['docker', 'logs', '-f', '--tail', TAIL, spec.id ?? '']
  }
  if (spec.kind === 'kube') return kubeModel.logArgs(spec) as string[]
  throw new Error('invalid source')
}

class LogStreams {
  private readonly streams = new Map<string, CommandStream>()

  constructor(private readonly ctx: AppContext) {}

  async start(connection: Shell, spec: Spec): Promise<string> {
    const args = commandOf(spec)
    const privileged =
      spec.sudo || (spec.kind === 'docker' && connection.dockerSudo) || (spec.kind === 'kube' && connection.kubeSudo)
    const sudo = privileged ? sudoOf(connection) : undefined
    const bin = spec.kind === 'kube' ? (await kubeBin(connection, this.ctx.t)) + ' ' : ''
    const command = `exec ${sudo ? sudo.prefix + ' ' : ''}${bin}${args.map(quote).join(' ')}`
    const stream = await new Promise<CommandStream>((resolve, reject) =>
      connection.client.exec(command, (error, opened) => (error ? reject(error) : resolve(opened))),
    )
    if (sudo?.input) stream.write(sudo.input)
    const id = crypto.randomUUID()
    this.streams.set(id, stream)
    this.forward(id, stream, spec.kind)
    return id
  }

  stop(id: string): void {
    const stream = this.streams.get(id)
    if (!stream) return
    this.streams.delete(id)
    try {
      stream.signal?.('TERM')
    } catch {
      // the server may not support signals
    }
    stream.close()
  }

  /** Splits each channel into lines, sent to the window in batches. */
  private forward(id: string, stream: CommandStream, kind: string): void {
    const { window } = this.ctx
    let pending: LogLine[] = []
    let timer: NodeJS.Timeout | undefined
    const flush = () => {
      timer = undefined
      if (pending.length) window.send('log:data', id, pending.slice(-MAX_BATCH))
      pending = []
    }
    const splitter = (isError: boolean) => {
      let buffer = ''
      return (chunk: string) => {
        buffer += chunk
        const parts = buffer.split('\n')
        buffer = parts.pop() ?? ''
        for (const line of parts)
          if (line.trim()) pending.push(logFormat.normalize(kind, line.replace(/\r$/, ''), isError) as LogLine)
        timer ??= setTimeout(flush, FLUSH_MS)
      }
    }
    stream.setEncoding('utf8')
    stream.on('data', splitter(false))
    stream.stderr.setEncoding('utf8')
    stream.stderr.on('data', splitter(true))
    stream.on('close', code => {
      clearTimeout(timer)
      flush()
      this.streams.delete(id)
      window.send('log:end', id, code)
    })
  }
}

/** Favorite searches: one JSON file in the configuration folder for every source. */
export class LogFavorites {
  private items: LogFavorite[] = []

  constructor(private readonly root: () => string) {}

  private get file(): string {
    return path.join(this.root(), 'log-favorites.json')
  }

  load(): void {
    try {
      this.items = JSON.parse(fs.readFileSync(this.file, 'utf8')) as LogFavorite[]
    } catch {
      this.items = []
    }
  }

  list(): LogFavorite[] {
    return this.items
  }

  add(favorite: Partial<LogFavorite>): LogFavorite[] {
    const text = String(favorite.text || '')
    this.items.push({
      id: crypto.randomUUID(),
      name: String(favorite.name || favorite.text || 'Log').slice(0, 60),
      source: favorite.source,
      text,
      level: favorite.level || 'all',
    } as LogFavorite)
    return this.save()
  }

  remove(id: string): LogFavorite[] {
    this.items = this.items.filter(f => f.id !== id)
    return this.save()
  }

  private save(): LogFavorite[] {
    fs.writeFileSync(this.file, JSON.stringify(this.items, null, 2))
    return this.items
  }
}

export function registerLogs(ctx: AppContext): LogFavorites {
  const streams = new LogStreams(ctx)
  const favorites = new LogFavorites(() => ctx.settings.configRoot)
  handle('log:start', (connId, spec) => streams.start(ctx.connections.shell(connId), spec as Spec))
  handle('log:stop', id => streams.stop(id))
  handle('favs:list', () => favorites.list())
  handle('favs:save', favorite => favorites.add(favorite))
  handle('favs:delete', id => favorites.remove(id))
  return favorites
}

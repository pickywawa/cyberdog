// Kubernetes: contexts, namespaces, resources and their actions, through the server's kubectl.
import type { KubeInfo, KubeList, KubeQuery } from '@shared/ops/types'
import * as kubeModel from '../../../shared/kube/kube'
import { summarize } from '../../../shared/kube/kube-resources'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { kubeError, kubeJson, kubectl, type Shell } from './kubectl'

const MAX_LIST = 40e6

async function info(connection: Shell, ctx: AppContext): Promise<KubeInfo> {
  const list = await kubectl(connection, ctx.t, kubeModel.contextsArgs())
  const current = await kubectl(connection, ctx.t, kubeModel.currentArgs())
  if (list.code !== 0 && kubeModel.errorKind(list.out)) throw kubeError(list, ctx.t)
  const contexts =
    list.code === 0
      ? list.out
          .split('\n')
          .map(s => s.trim())
          .filter(s => kubeModel.CONTEXT.test(s) && !/^W\d{4} /.test(s))
      : []
  return {
    bin: connection.kubeBin,
    sudo: !!connection.kubeSudo,
    contexts,
    current: current.code === 0 ? (current.out.trim().split('\n').pop() ?? '') : '',
  } as KubeInfo
}

/** Pods get their CPU and memory from `kubectl top` when the metrics server answers. */
async function list(connection: Shell, ctx: AppContext, query: KubeQuery): Promise<KubeList> {
  const [result, top] = await Promise.all([
    kubectl(connection, ctx.t, kubeModel.listArgs(query), { max: MAX_LIST, timeout: 45000 }),
    query.kind === 'pods' ? kubectl(connection, ctx.t, kubeModel.topArgs(query)).catch(() => null) : null,
  ])
  if (result.code !== 0) throw kubeError(result, ctx.t)
  if (result.out.length >= MAX_LIST) throw new Error(ctx.t('kube.err.too_big'))
  const items = summarize(kubeJson(result.out))
  const metrics = top?.code === 0 ? kubeModel.parseTop(top.out, query.namespace) : null
  if (metrics) for (const item of items) Object.assign(item, metrics.get(`${item.namespace}/${item.name}`) || {})
  return { items, metrics: !!metrics, sudo: !!connection.kubeSudo, bin: connection.kubeBin } as KubeList
}

export function registerKube(ctx: AppContext): void {
  const { t } = ctx
  const shell = (connId: string) => ctx.connections.shell(connId)
  handle('kube:info', connId => info(shell(connId), ctx))
  handle('kube:namespaces', async (connId, query) => {
    const result = await kubectl(shell(connId), t, kubeModel.namespacesArgs(query || {}))
    if (result.code !== 0) throw kubeError(result, t)
    const names = (result.out.trim().split('\n').pop() ?? '').split(/\s+/)
    return names.filter(name => kubeModel.NAME.test(name)).sort()
  })
  handle('kube:list', (connId, query) => list(shell(connId), ctx, query))
  handle('kube:text', async (connId, query) => {
    const result = await kubectl(shell(connId), t, kubeModel.textArgs(query))
    if (result.code !== 0) throw kubeError(result, t)
    return result.out
  })
  handle('kube:action', async (connId, query) => {
    const result = await kubectl(shell(connId), t, kubeModel.actionArgs(query), { timeout: 60000 })
    if (result.code !== 0) throw kubeError(result, t)
    return result.out.trim()
  })
}

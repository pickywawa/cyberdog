// SSH tunnels (port forwarding): saved definitions, IPC and lifecycle. The forwarding itself is in tunnels.ts.
// The Mac App Store edition ships build/mas/stubs/tunnel-service.ts instead (a local listener needs network.server).
import type { TunnelDef, TunnelList } from '@shared/workspace/types'
import path from 'node:path'
import * as serverType from '../../../shared/servers/server-type'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { readList, writeList } from '../../core/persistent-list'
import { createTunnels, normalize, type TunnelClient } from './tunnels'

export interface TunnelsFeature {
  removeServer(serverId: string): void
}

/** a dedicated SSH connection to the server (servers of a workspace are resolved by it) */
async function connectFor(ctx: AppContext, serverId: string): Promise<TunnelClient> {
  const { extension, servers, ssh } = ctx
  const ticket = extension.beginConnection?.(serverId)
  let client: Awaited<ReturnType<typeof ssh.connect>> | undefined
  try {
    const server = extension.owns(serverId) ? await extension.resolveServer(serverId) : servers.find(serverId)
    if (!serverType.isShell(server)) throw new Error('tunnel.ssh_only')
    client = await ssh.connect(server, { ticket })
    return client as unknown as TunnelClient
  } catch (e) {
    client?.end()
    throw e
  } finally {
    extension.endConnection?.(ticket)
  }
}

function loadDefs(file: string): TunnelDef[] {
  try {
    return readList(file) as TunnelDef[]
  } catch (e) {
    console.error('Cannot read tunnels:', e)
    return []
  }
}

export function registerTunnelService(ctx: AppContext): TunnelsFeature {
  const file = path.join(ctx.app.getPath('userData'), 'tunnels.json')
  let defs = loadDefs(file)
  const save = (next: TunnelDef[]): void => {
    defs = next
    writeList(file, defs)
  }
  const tunnels = createTunnels({
    send: (channel, status) => ctx.window.send(channel, status),
    connect: serverId => connectFor(ctx, serverId),
  })
  const list = (): TunnelList => ({ defs, states: tunnels.states() })
  const defOf = (id: string): TunnelDef => {
    const def = defs.find(d => d.id === id)
    if (!def) throw new Error('tunnel.not_found')
    return def
  }

  handle('tunnels:list', list)
  handle('tunnels:save', draft => {
    const def = normalize(draft)
    ctx.servers.find(def.serverId)
    const exists = defs.some(x => x.id === def.id)
    if (exists && tunnels.isRunning(def.id)) tunnels.stop(def.id)
    save(exists ? defs.map(x => (x.id === def.id ? def : x)) : [...defs, def])
    return { ...list(), id: def.id }
  })
  handle('tunnels:delete', id => {
    tunnels.stop(id)
    save(defs.filter(d => d.id !== id))
    return list()
  })
  handle('tunnels:start', id => tunnels.start(defOf(id)))
  handle('tunnels:stop', id => {
    tunnels.stop(id)
    return tunnels.states()
  })
  ctx.app.on('before-quit', () => tunnels.stopAll())

  return {
    removeServer(serverId) {
      tunnels.stopServer(serverId)
      if (defs.some(d => d.serverId === serverId)) save(defs.filter(d => d.serverId !== serverId))
    },
  }
}

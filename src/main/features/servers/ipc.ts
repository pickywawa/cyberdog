// Servers, groups and saved paths: the lists of the sidebar and of the explorer's bookmarks.
import crypto from 'node:crypto'
import type { AssetDraft, Group, SavedPath } from '@shared/servers/types'
import type { AppContext, Feature } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { ServerEditor } from './server-editor'

/** Sets or removes optional flags of an item. */
function applyFlags(item: object, patch: object, keys: readonly string[]): void {
  const target = item as Record<string, unknown>
  const values = patch as Record<string, unknown>
  for (const key of keys) {
    if (!(key in values)) continue
    if (values[key]) target[key] = true
    else Reflect.deleteProperty(target, key)
  }
}

const byIds = (ids: string[]) => (a: { id: string }, b: { id: string }) => ids.indexOf(a.id) - ids.indexOf(b.id)

function registerServers(ctx: AppContext, removeTunnels: (serverId: string) => void): void {
  const { config, extension, servers } = ctx
  const editor = new ServerEditor(ctx)
  handle('servers:list', () => {
    Promise.resolve(extension.init()).catch(() => {})
    return servers.list()
  })
  handle('servers:save', draft => editor.save(draft))
  handle('servers:delete', async id => {
    await extension.beforeDeleteServer?.(id)
    removeTunnels(id)
    if (extension.owns(id)) return extension.removeServer(id)
    config.servers = config.servers.filter(s => s.id !== id)
    config.persistServers()
    return servers.list()
  })
  handle('servers:reorder', ids => {
    config.servers.sort(byIds(ids))
    config.persistServers()
    return servers.list()
  })
  // a light change (favorite, group) that leaves the connection alone
  handle('servers:update', async (id, patch) => {
    const server = servers.find(id)
    if (extension.owns(id)) return extension.updateServer(server, patch)
    applyFlags(server, patch, ['favorite'])
    if ('group' in patch) {
      if (patch.group && config.groups.some(g => g.id === patch.group)) server.group = patch.group
      else delete server.group
    }
    config.persistServers()
    return servers.list()
  })
}

export const allGroups = (ctx: AppContext): Group[] => [...ctx.config.groups, ...ctx.extension.groups()]
export const allPaths = (ctx: AppContext): SavedPath[] => [...ctx.config.savedPaths, ...ctx.extension.paths()]

function saveGroup(ctx: AppContext, draft: AssetDraft): Group[] {
  const { config, t } = ctx
  const name = draft.name?.trim()
  if (!name) throw new Error(t('err.group_name_required'))
  const clash = config.groupByName(name)
  if (clash && clash.id !== draft.id) throw new Error(t('err.group_exists'))
  let group = config.groups.find(g => g.id === draft.id)
  if (!group) {
    group = { id: crypto.randomUUID(), name }
    config.groups.push(group)
  }
  group.name = name
  config.persistGroups()
  return allGroups(ctx)
}

function registerGroups(ctx: AppContext): void {
  const { config, extension, servers } = ctx
  handle('groups:list', () => allGroups(ctx))
  handle('groups:save', async draft => {
    if (await extension.routeAsset('groups', draft)) return allGroups(ctx)
    const groups = saveGroup(ctx, draft)
    await extension.finishAssetMove(draft)
    return groups
  })
  handle('groups:update', (id, patch) => {
    if (extension.updateGroup(id, patch)) return allGroups(ctx)
    const group = config.groups.find(g => g.id === id)
    if (!group) return allGroups(ctx)
    applyFlags(group, patch, ['collapsed', 'favorite'])
    config.persistGroups()
    return allGroups(ctx)
  })
  handle('groups:reorder', ids => {
    config.groups.sort(byIds(ids))
    config.persistGroups()
    return allGroups(ctx)
  })
  handle('groups:delete', async id => {
    if (await extension.deleteAsset('groups', id)) return { groups: allGroups(ctx), servers: servers.list() }
    config.groups = config.groups.filter(g => g.id !== id)
    for (const server of config.servers) if (server.group === id) delete server.group
    config.persistGroups()
    config.persistServers()
    return { groups: allGroups(ctx), servers: servers.list() }
  })
}

/** A saved path: absolute or in the home folder; with a server, only for that server. */
function savePath(ctx: AppContext, draft: AssetDraft & { path?: string; serverId?: string }): void {
  const { config, servers, t } = ctx
  config.assertPathsReadable()
  const dir = String(draft.path || '').trim()
  if (!dir.startsWith('/') && dir !== '~' && !dir.startsWith('~/')) throw new Error(t('err.path_required'))
  const server = draft.serverId ? servers.find(draft.serverId) : null
  let entry = config.savedPaths.find(p => p.id === draft.id)
  if (!entry) {
    entry = { id: crypto.randomUUID(), name: '', path: dir }
    config.savedPaths.push(entry)
  }
  Object.assign(entry, { name: String(draft.name || '').trim(), path: dir })
  if (draft.serverId && server) {
    entry.serverId = draft.serverId
    entry.server = { host: server.host, port: server.port, user: server.user }
  } else {
    delete entry.serverId
    delete entry.server
  }
  config.persistPaths()
}

function registerPaths(ctx: AppContext): void {
  const { config, extension } = ctx
  handle('paths:list', () => allPaths(ctx))
  handle('paths:save', async draft => {
    if (await extension.routeAsset('paths', draft)) return allPaths(ctx)
    savePath(ctx, draft)
    await extension.finishAssetMove(draft)
    return allPaths(ctx)
  })
  handle('paths:delete', async id => {
    if (await extension.deleteAsset('paths', id)) return allPaths(ctx)
    config.assertPathsReadable()
    config.savedPaths = config.savedPaths.filter(p => p.id !== id)
    config.persistPaths()
    return allPaths(ctx)
  })
}

export const registerServerFeatures: Feature<{ setTunnelRemover(fn: (serverId: string) => void): void }> = ctx => {
  let removeTunnels: (serverId: string) => void = () => {}
  registerServers(ctx, serverId => removeTunnels(serverId))
  registerGroups(ctx)
  registerPaths(ctx)
  return {
    setTunnelRemover(fn) {
      removeTunnels = fn
    },
  }
}

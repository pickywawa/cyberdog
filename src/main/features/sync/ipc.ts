// Synchronized folders (sync-manager.js): a local folder kept in sync with a folder on a server, compared with a
// preview, or watched and every change sent.
import type { SyncComparison } from '@shared/transfers/types'
import os from 'node:os'
import path from 'node:path'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import type { FileConnections } from '../files/file-connections'
import transferFiles from '../transfers/transfer-files'
import type { TransferQueue } from '../transfers/queue'
import { SyncManager } from './sync-manager'

interface PairAccess {
  bookmark?: string
}

function createManager(ctx: AppContext, queue: TransferQueue, fileConnections: FileConnections): SyncManager {
  const { app, platform, t, window } = ctx
  const userData = app.getPath('userData')
  return new SyncManager({
    file: path.join(userData, 'sync-pairs.json'),
    dir: path.join(userData, 'sync'),
    transfers: queue.transfers,
    side: async (ref: Parameters<FileConnections['resolve']>[0]) => {
      const files = await fileConnections.resolve(ref)
      return files ? transferFiles.sftpSide(files) : transferFiles.diskSide
    },
    send: (views: unknown) => window.sendUntyped('sync:update', views),
    notify: (text: string, error?: unknown) => window.send('toast', text, !!error),
    t: (key: string, values?: Record<string, unknown>) => t(key, values),
    // sandboxed build: a folder chosen before a restart is reached through its security-scoped bookmark
    access: (pair: PairAccess) => {
      if (!platform.isMas || !pair.bookmark) return () => {}
      try {
        return app.startAccessingSecurityScopedResource(pair.bookmark) || (() => {})
      } catch {
        return () => {}
      }
    },
  })
}

export function registerSync(ctx: AppContext, queue: TransferQueue, fileConnections: FileConnections): SyncManager {
  const { connections, platform, t } = ctx
  const manager = createManager(ctx, queue, fileConnections)
  /** folder -> security-scoped bookmark of the folders picked in this session */
  const pickedBookmarks = new Map<string, string>()
  handle('sync:list', serverId => manager.list(serverId || undefined))
  handle('sync:pick-local', async current => {
    const r = await ctx.window.showOpenDialog({
      title: t('sync.local'),
      defaultPath: current || os.homedir(),
      properties: ['openDirectory', 'createDirectory'],
      securityScopedBookmarks: platform.isMas,
    })
    const folder = r.filePaths[0]
    if (r.canceled || !folder) return null
    const bookmark = r.bookmarks?.[0]
    if (bookmark) pickedBookmarks.set(folder, bookmark)
    return folder
  })
  handle('sync:save', pair => {
    if (!pair || typeof pair !== 'object') throw new Error('Invalid pair')
    const saved = pair.id ? manager.get(pair.id) : undefined
    const bookmark = pickedBookmarks.get(pair.local) || (saved?.local === pair.local ? saved.bookmark : undefined)
    const { id, serverId, local, remote, deleteRemote, excludes, watch } = pair
    return manager.save({ id, serverId, local, remote, deleteRemote, excludes, watch, bookmark })
  })
  handle('sync:remove', id => manager.remove(String(id)))
  // target: a pair's id, or the two panes of a tab
  handle('sync:compare', target => {
    if (typeof target === 'string') return manager.compare(target) as Promise<SyncComparison>
    const local = connections.get(target?.localConn)?.local
    if (!local) throw new Error(t('sync.err_local'))
    return manager.compare({
      serverId: target.serverId,
      remote: target.remote,
      local: local.nativePath(target.localPath),
      deleteRemote: false,
    }) as Promise<SyncComparison>
  })
  handle('sync:apply', (token, rels, options) =>
    manager.apply(String(token), Array.isArray(rels) ? rels.map(String) : [], { watch: !!options?.watch }),
  )
  handle('sync:watch', (id, on) => (on ? manager.start(String(id)) : manager.stop(String(id), { keep: false })))
  return manager
}

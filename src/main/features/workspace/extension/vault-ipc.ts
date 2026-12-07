// The vaults page's channels. Vault credentials never enter cloud payloads or the ordinary server store; changing a
// connector closes the connections and routes that used it.
import type { Routes } from '../bastions/routes'
import type { Workspace } from './workspace-state'

/** closes what a vault's servers opened (every vault's when id is empty) */
export function closeVaultConnections(w: Workspace, routes: Routes, id?: string): void {
  if (id) routes.closeDependency(null, id)
  else routes.closeAll()
  w.endConnections(c => !!c.server?.vaultId && (!id || c.server.vaultId === id), w.d.pendingVaultClients)
}

/** closes the connections to one pinned server */
const closeServer = (w: Workspace, id: string): void => w.endConnections(c => c.server?.id === id)

export function registerVaults(w: Workspace, routes: Routes, beforeDeleteServer: (id: string) => void): void {
  const { vaults, d } = w
  if (vaults.available === false) return
  const on = d.accountIPC
  on('vaults:list', () => vaults.list())
  on('vaults:save', async (value: Record<string, unknown>) => {
    const result = await vaults.saveConnector(value)
    closeVaultConnections(w, routes, result.id)
    w.vaultChanged()
    return result
  })
  on('vaults:browse', (id: string) => vaults.browse(id))
  on('vaults:preview', (id: string, itemId: string) => vaults.preview(id, itemId))
  on('vaults:pin', async (value: Record<string, unknown>) => {
    const id = await vaults.pin(value)
    routes.closeDependency(id)
    closeServer(w, id)
    w.vaultChanged()
    return d.list()
  })
  on('vaults:unpin', (id: string) => {
    beforeDeleteServer(id)
    vaults.unpin(id)
    closeServer(w, id)
    w.vaultChanged()
    return d.list()
  })
  on('vaults:remove', async (id: string) => {
    for (const pin of w.vaultPins().filter(s => s.vaultId === id)) beforeDeleteServer(pin.id)
    await vaults.remove(id)
    closeVaultConnections(w, routes, id)
    w.vaultChanged()
  })
  on('vaults:unlock', async (id: string, token: unknown) => {
    const result = await vaults.unlock(id, token)
    w.vaultChanged()
    return result
  })
  on('vaults:lock', (id: string) => {
    vaults.lock(id)
    closeVaultConnections(w, routes, id)
    w.vaultChanged()
  })
}

// The workspace extension: the Cyberdog account and its teams, the secret vaults and the bastions, assembled from
// what the core gives it. Team permissions are enforced server-side from the verified account session; vault
// credentials never enter cloud payloads or the ordinary server store.
import type { WorkspaceExtension } from '../../../core/extension'
import { createConfigHooks } from '../bastions/config'
import type { RouteServer } from '../bastions/route-model'
import { createCloudAccount, type AccountState, type CloudAccount } from '../cloud/cloud-account'
import cloudConfig from '../config.json'
import { createServerAuth } from '../server-auth'
import { createVaults } from '../vaults/secret-vaults'
import { accountChanged, recheckSharedConnections, registerAccount } from './account-ipc'
import { createRouteService } from './route-service'
import { SharedAssets } from './shared-assets'
import { TeamServers } from './team-servers'
import { registerVaults } from './vault-ipc'
import { Workspace, type ExtensionDeps } from './workspace-state'

/** the account, unless the host brings its own (a test, or the stub of the Mac App Store edition) */
function accountFor(d: ExtensionDeps, onChange: (state: AccountState) => void): CloudAccount {
  const { host } = d
  return (
    host.cloud?.(onChange) ??
    createCloudAccount({
      config: cloudConfig,
      fetch: host.fetch,
      safeStorage: host.safeStorage,
      directory: host.userData,
      onChange,
    })
  )
}

export function createExtension(d: ExtensionDeps): WorkspaceExtension & { available: boolean } {
  const { host } = d
  const serverAuth = createServerAuth({
    storage: host.safeStorage,
    readPrivateKey: file => d.readPrivateKey(file),
    keyPassphrase: id => d.keyPassphrase?.(id),
  })
  // the account reports its lists once it is set up: the workspace exists by then
  const cloud = accountFor(d, state => accountChanged(w, state))
  const vaults =
    host.vaults ??
    createVaults({
      directory: host.userData,
      safeStorage: host.safeStorage,
      fetch: host.fetch,
      authorize: async () => {},
    })
  const w = new Workspace(d, cloud, vaults)
  registerAccount(w)
  const { routes, validateServer, beforeDeleteServer } = createRouteService(w)
  registerVaults(w, routes, beforeDeleteServer)
  recheckSharedConnections(w, d)
  const team = new TeamServers(w, serverAuth)
  const assets = new SharedAssets(w)

  const extension = {
    ...createConfigHooks(
      () => d.servers,
      () => w.vaultPins() as unknown as RouteServer[],
    ),
    validateServer,
    beforeDeleteServer,
    beginConnection: (id: string) => routes.begin(id),
    endConnection: (ticket: unknown) => routes.finish(ticket as never),
    openConnection: (s: unknown, options: unknown) => routes.open(s as RouteServer, options as never),
    available: true,
    init: () => cloud.init(),
    refresh: () => (cloud.state().signedIn ? cloud.refresh() : Promise.resolve()),
    servers: () => team.list(),
    owns: (id: string) => team.owns(id),
    handlesServerData: (draft: Record<string, unknown>) => team.handlesServerData(draft),
    saveServer: (draft: Record<string, unknown>) => team.save(draft),
    removeServer: (id: string) => team.remove(id, beforeDeleteServer),
    updateServer: (s: never, patch: { group?: string | null }) => team.update(s, patch),
    resolveServer: (id: string) => team.resolve(id),
    connectionAuth: (s: never) => team.connectionAuth(s),
    saveCredentials: (s: never, patch: never) => team.saveCredentials(s, patch),
    groups: () => assets.groups(),
    actions: () => assets.of('actions'),
    paths: () => assets.of('paths'),
    updateGroup: assets.updateGroup.bind(assets),
    routeAsset: assets.route.bind(assets),
    finishAssetMove: assets.finishMove.bind(assets),
    deleteAsset: assets.delete.bind(assets),
    resolveAction: (script: Record<string, unknown>, server: { teamId?: string } | undefined) =>
      assets.resolveAction(script, server),
  }
  // the core's types are those of the window's lists; the extension's lists carry the same fields and more
  return extension as unknown as WorkspaceExtension & { available: boolean }
}

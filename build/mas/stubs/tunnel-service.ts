// Mac App Store edition: no SSH tunnels (they listen on local ports).
import type { AppContext } from '../../core/app-context'

export interface TunnelsFeature {
  removeServer(serverId: string): void
}

export function registerTunnelService(_ctx: AppContext): TunnelsFeature {
  return { removeServer() {} }
}

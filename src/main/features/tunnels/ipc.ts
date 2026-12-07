// SSH tunnels (port forwarding, tunnel-service.ts), kept in userData.
import type { AppContext } from '../../core/app-context'
import { registerTunnelService, type TunnelsFeature } from './tunnel-service'

export type { TunnelsFeature } from './tunnel-service'

export function registerTunnels(ctx: AppContext): TunnelsFeature {
  return registerTunnelService(ctx)
}

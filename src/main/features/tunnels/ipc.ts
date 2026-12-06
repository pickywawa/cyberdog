// SSH tunnels (port forwarding, tunnels-main.js), kept in userData.
import { app, ipcMain } from 'electron'
import * as serverType from '../../../shared/servers/server-type'
import type { AppContext } from '../../core/app-context'
import * as persistentList from '../../core/persistent-list'
import tunnelsMain from './tunnels-main'

export interface TunnelsFeature {
  removeServer(serverId: string): void
}

export function registerTunnels(ctx: AppContext): TunnelsFeature {
  return tunnelsMain.register({
    ipcMain,
    app,
    send: ctx.window.sendUntyped,
    extension: ctx.extension,
    find: (id: string) => ctx.servers.find(id),
    connect: (...args: Parameters<AppContext['ssh']['connect']>) => ctx.ssh.connect(...args),
    serverType,
    readList: persistentList.readList,
    writeList: persistentList.writeList,
  }) as TunnelsFeature
}

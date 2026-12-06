// SSH tunnels (port forwarding): definitions, IPC and lifecycle. The forwarding itself is in tunnels.js.
// The Mac App Store edition ships build/mas/stubs/src/tunnels-main.js instead (a local listener needs network.server).
const path = require('path')
const tunnelTools = require('./tunnels')

exports.register = ({ ipcMain, app, send, extension, find, connect, serverType, readList, writeList }) => {
  const tunnelsFile = () => path.join(app.getPath('userData'), 'tunnels.json')
  let tunnelDefs = []
  try { tunnelDefs = readList(tunnelsFile()) } catch (e) { console.error('Cannot read tunnels:', e) }
  const saveTunnels = () => writeList(tunnelsFile(), tunnelDefs)
  const tunnels = tunnelTools.createTunnels({
    send,
    connect: async sid => {
      const ticket = extension.beginConnection?.(sid)
      let client
      try {
        const server = extension.owns(sid) ? await extension.resolveServer(sid) : find(sid)
        if (!serverType.isShell(server)) throw new Error('tunnel.ssh_only')
        client = await connect(server, { ticket })
        return client
      } catch (e) { client?.end(); throw e } finally { extension.endConnection?.(ticket) }
    },
  })
  const tunnelDef = id => tunnelDefs.find(d => d.id === id) ?? (() => { throw new Error('tunnel.not_found') })()
  ipcMain.handle('tunnels:list', () => ({ defs: tunnelDefs, states: tunnels.states() }))
  ipcMain.handle('tunnels:save', (_, d) => {
    const def = tunnelTools.normalize(d)
    find(def.serverId)
    const i = tunnelDefs.findIndex(x => x.id === def.id)
    if (i >= 0 && tunnels.isRunning(def.id)) tunnels.stop(def.id)
    tunnelDefs = i >= 0 ? tunnelDefs.map(x => x.id === def.id ? def : x) : [...tunnelDefs, def]
    saveTunnels()
    return { defs: tunnelDefs, states: tunnels.states(), id: def.id }
  })
  ipcMain.handle('tunnels:delete', (_, id) => {
    tunnels.stop(id)
    tunnelDefs = tunnelDefs.filter(d => d.id !== id)
    saveTunnels()
    return { defs: tunnelDefs, states: tunnels.states() }
  })
  ipcMain.handle('tunnels:start', (_, id) => tunnels.start(tunnelDef(id)))
  ipcMain.handle('tunnels:stop', (_, id) => { tunnels.stop(id); return tunnels.states() })
  app.on('before-quit', () => tunnels.stopAll())

  return {
    removeServer(id) {
      tunnels.stopServer(id)
      if (tunnelDefs.some(d => d.serverId === id)) { tunnelDefs = tunnelDefs.filter(d => d.serverId !== id); saveTunnels() }
    },
  }
}

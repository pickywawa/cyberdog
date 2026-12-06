// Mac App Store edition: the App Store delivers the updates.
module.exports = function createUpdater({ ipcMain }) {
  ipcMain.handle('app:update:status', () => ({ state: 'current' }))
  return { setAutoDownload() {}, check() {} }
}

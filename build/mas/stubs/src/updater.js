module.exports = function createUpdater({ ipcMain }) {
  ipcMain.handle('app:update:status', () => ({ state: 'current' }))
  return { setAutoDownload() {}, check() {} }
}

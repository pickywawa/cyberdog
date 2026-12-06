// Mac App Store edition: no local terminal (a sandboxed shell would only see the app container).
exports.register = ({ ipcMain }) => {
  ipcMain.handle('lterm:available', () => false)
}

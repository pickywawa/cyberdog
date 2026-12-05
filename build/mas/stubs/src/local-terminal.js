exports.register = ({ ipcMain }) => { ipcMain.handle('lterm:available', () => false) }

// Local terminal: a shell of this computer, in a tab (node-pty).
// The Mac App Store edition ships build/mas/stubs/src/local-terminal.js instead: a sandboxed shell would only see the app container.
const fs = require('fs')
const os = require('os')
const path = require('path')

exports.register = ({ ipcMain, conns, send, drop, isWin }) => {
  let pty = null
  try { pty = require('node-pty'); require('./pty-helper').fix() } catch (e) { console.warn('Local terminal unavailable:', e.message) }
  const LOCAL_TERMINAL = { id: 'local-terminal', type: 'local', name: 'Local' }
  function localShell() {
    if (isWin) return { file: process.env.COMSPEC && /powershell|pwsh/i.test(process.env.COMSPEC) ? process.env.COMSPEC : 'powershell.exe', args: ['-NoLogo'] }
    let file = process.env.SHELL
    try { file ||= os.userInfo().shell } catch {}
    if (!file || !fs.existsSync(file)) file = fs.existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/bash'
    return { file, args: ['-l'] }
  }
  ipcMain.handle('lterm:available', () => !!pty)
  ipcMain.handle('lterm:open', (_, id, cols, rows, cwd) => {
    if (!pty) throw new Error('lterm.unavailable')
    if (typeof id !== 'string' || conns.has(id)) throw new Error('invalid')
    const { file, args } = localShell()
    const dir = typeof cwd === 'string' && cwd && fs.existsSync(cwd) && fs.statSync(cwd).isDirectory() ? cwd : os.homedir()
    const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'Cyberdog' }
    delete env.ELECTRON_RUN_AS_NODE
    const p = pty.spawn(file, args, { name: 'xterm-256color', cols: cols > 0 ? cols : 80, rows: rows > 0 ? rows : 24, cwd: dir, env })
    conns.set(id, { pty: p, server: LOCAL_TERMINAL, tmp: [] })
    p.onData(d => send('term:data', id, d))
    p.onExit(() => drop(id))
    return { shell: path.basename(file) }
  })
}

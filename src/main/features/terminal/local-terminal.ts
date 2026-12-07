// The local terminal: a shell of this computer, in a tab (node-pty).
// The Mac App Store edition ships build/mas/stubs/local-terminal.ts instead: a sandboxed shell would only see the app
// container.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type * as NodePty from 'node-pty'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'

const LOCAL_TERMINAL = { id: 'local-terminal', type: 'local', name: 'Local' }

/** node-pty, a native module: missing or not built for this Electron, the local terminal is unavailable */
const loading: Promise<typeof NodePty | null> = import('node-pty').catch((error: Error) => {
  console.warn('Local terminal unavailable:', error.message)
  return null
})

interface Shell {
  file: string
  args: string[]
}

/** the user's shell: PowerShell on Windows, $SHELL (a login shell) elsewhere */
function localShell(isWin: boolean): Shell {
  const comspec = process.env.COMSPEC
  if (isWin)
    return { file: comspec && /powershell|pwsh/i.test(comspec) ? comspec : 'powershell.exe', args: ['-NoLogo'] }
  let file = process.env.SHELL
  try {
    file ||= os.userInfo().shell ?? undefined
  } catch {
    // no user database entry
  }
  if (!file || !fs.existsSync(file)) file = fs.existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/bash'
  return { file, args: ['-l'] }
}

const isFolder = (dir: unknown): dir is string =>
  typeof dir === 'string' && !!dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()

export function registerLocalTerminal(ctx: AppContext): void {
  const { connections, window } = ctx
  handle('lterm:available', async () => !!(await loading))

  handle('lterm:open', async (id, cols, rows, cwd) => {
    const pty = await loading
    if (!pty) throw new Error('lterm.unavailable')
    if (typeof id !== 'string' || connections.has(id)) throw new Error('invalid')
    const { file, args } = localShell(ctx.platform.isWin)
    const env: Record<string, string | undefined> = {
      ...process.env,
      ...{ TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'Cyberdog' },
    }
    delete env.ELECTRON_RUN_AS_NODE
    const shell = pty.spawn(file, args, {
      ...{ name: 'xterm-256color', cols: cols > 0 ? cols : 80, rows: rows > 0 ? rows : 24 },
      ...{ cwd: isFolder(cwd) ? cwd : os.homedir(), env },
    })
    connections.add(id, { pty: shell, server: LOCAL_TERMINAL as never })
    shell.onData(data => window.send('term:data', id, data))
    shell.onExit(() => connections.drop(id))
    return { shell: path.basename(file) }
  })
}

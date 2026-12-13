// A bench for the IPC handlers of the main process: Electron's ipcMain is replaced by a table of handlers, and the
// "server" is a real /bin/sh whose PATH holds only stub programs. Every command a handler builds is therefore parsed
// by a real shell, and each stub records the arguments it received: a value that escaped its quotes shows up as a
// split argument or as the output of a command substitution, never as one literal argument.
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'vitest'
import type { AppContext } from '../../../src/main/core/app-context'
import type { Connection } from '../../../src/main/core/connections'

type Handler = (event: unknown, ...args: unknown[]) => unknown
type Listener = (event: unknown, ...args: unknown[]) => void

/**
 * A case whose commands run in the /bin/sh of the bench: a POSIX shell and shell-script stubs, which a Windows
 * runner does not have (the servers Cyberdog sends these commands to are POSIX, whatever this computer is).
 */
export const itRunsCommands = it.skipIf(process.platform === 'win32')

export const handlers = new Map<string, Handler>()
export const listeners = new Map<string, Listener>()

/** what `vi.mock('electron', …)` returns in the tests that use this bench */
export const electronMock = {
  ipcMain: {
    handle: (channel: string, handler: Handler) => handlers.set(channel, handler),
    on: (channel: string, listener: Listener) => listeners.set(channel, listener),
  },
  safeStorage: { isEncryptionAvailable: () => false, decryptString: () => '' },
  app: { getPath: () => os.tmpdir() },
}

/** Calls a channel as the window would. */
export const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => {
  const handler = handlers.get(channel)
  if (!handler) throw new Error('no handler for ' + channel)
  return new Promise(resolve => resolve(handler({}, ...args)))
}

export const send = (channel: string, ...args: unknown[]): void => listeners.get(channel)?.({}, ...args)

// a stub records its name and arguments, prints $OUT/<name> and exits with $OUT/<name>.code
const STUB = `#!/bin/sh
n=\${0##*/}
{ printf '%s' "$n"; for a in "$@"; do printf '\\037%s' "$a"; done; printf '\\036'; } >> "$CALLS"
[ -f "$OUT/$n" ] && /bin/cat "$OUT/$n"
[ -f "$OUT/$n.code" ] && exit "$(/bin/cat "$OUT/$n.code")"
exit 0
`
// sudo drops its own options and runs the rest; id says we are not root, so asRoot() goes through sudo
const SUDO = `#!/bin/sh
{ printf 'sudo'; for a in "$@"; do printf '\\037%s' "$a"; done; printf '\\036'; } >> "$CALLS"
while :; do case "$1" in -S|-n) shift ;; -p|-u) shift 2 ;; *) break ;; esac; done
exec "$@"
`
const PROGRAMS = ['systemctl', 'journalctl', 'tail', 'docker', 'kubectl', 'crontab', 'gzip', 'psql', 'mysql', 'dnf']

export interface Call {
  program: string
  args: string[]
}

export interface Server {
  connection: Connection
  /** the stub programs run so far, with their arguments */
  calls(): Call[]
  /** what a stub prints, and its exit code */
  answer(program: string, out: string, code?: number): void
  /** what the server answers to this exact command line, without running it */
  reply(command: string, out: string): void
  /** the command lines handed to the shell */
  commands: string[]
}

/** a channel that answers a fixed text, then closes */
function replied(text: string) {
  const stream = Object.assign(new EventEmitter(), {
    stderr: Object.assign(new EventEmitter(), { setEncoding() {} }),
    setEncoding() {},
    end() {
      setImmediate(() => {
        stream.emit('data', text)
        stream.emit('close', 0)
      })
    },
    write() {},
    close() {},
  })
  return stream
}

export function fakeServer(): Server {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-ipc-'))
  const bin = path.join(dir, 'bin')
  const out = path.join(dir, 'out')
  const calls = path.join(dir, 'calls')
  fs.mkdirSync(bin)
  fs.mkdirSync(out)
  fs.writeFileSync(calls, '')
  for (const name of PROGRAMS) fs.writeFileSync(path.join(bin, name), STUB, { mode: 0o755 })
  fs.writeFileSync(path.join(bin, 'sudo'), SUDO, { mode: 0o755 })
  fs.writeFileSync(path.join(bin, 'id'), '#!/bin/sh\necho 1000\n', { mode: 0o755 })
  fs.symlinkSync('/bin/sh', path.join(bin, 'sh'))
  const commands: string[] = []
  const replies = new Map<string, string>()

  const client = {
    exec(command: string, callback: (error: Error | undefined, stream: unknown) => void) {
      commands.push(command)
      const reply = replies.get(command)
      if (reply !== undefined) return callback(undefined, replied(reply))
      const child = spawn('/bin/sh', ['-c', command], { env: { PATH: bin, CALLS: calls, OUT: out, HOME: dir } })
      // the channel of ssh2: stdout's events, stderr, stdin and the exit code on close
      const stream = Object.assign(new EventEmitter(), {
        stderr: child.stderr,
        setEncoding: (encoding: BufferEncoding) => child.stdout.setEncoding(encoding),
        end: (input?: string) => child.stdin.end(input),
        write: (data: string) => child.stdin.write(data),
        close: () => child.kill(),
        signal: () => child.kill('SIGTERM'),
      })
      child.stdout.on('data', data => stream.emit('data', data))
      child.on('close', code => stream.emit('close', code))
      callback(undefined, stream)
    },
    end() {},
    on() {},
    once() {},
  }
  return {
    connection: { client, tmp: [] } as unknown as Connection,
    commands,
    calls: () =>
      fs
        .readFileSync(calls, 'utf8')
        .split('\x1e')
        .filter(Boolean)
        .map(line => {
          const [program = '', ...args] = line.split('\x1f')
          return { program, args }
        }),
    reply: (command, text) => void replies.set(command, text),
    answer(program, text, code = 0) {
      fs.writeFileSync(path.join(out, program), text)
      fs.writeFileSync(path.join(out, program + '.code'), String(code))
    },
  }
}

/** The context a feature registers with: one connection, "c1", on the fake server; texts are their keys. */
export function contextFor(server: Server, extra: Partial<AppContext> = {}): AppContext & { sent: unknown[][] } {
  const sent: unknown[][] = []
  const shell = (id: string) => {
    if (id !== 'c1') throw new Error('err.lost')
    return server.connection
  }
  return {
    t: (key: string) => key,
    connections: { shell, get: (id: string) => (id === 'c1' ? server.connection : undefined) },
    window: { send: (...args: unknown[]) => sent.push(args), current: null },
    settings: { configRoot: os.tmpdir() },
    sent,
    ...extra,
  } as unknown as AppContext & { sent: unknown[][] }
}

/** values that would run a command, split an argument or read a variable if they ever reached the shell unquoted */
export const HOSTILE = [
  "nginx'; echo PWNED; '",
  'nginx; echo PWNED',
  '$(echo PWNED)',
  '`echo PWNED`',
  'a b',
  'x\necho PWNED',
  '$HOME',
  '--help',
  '../../etc/passwd',
]

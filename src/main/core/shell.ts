// Running commands on an SSH server: quoting, promisified callbacks, output capture, sudo.

/** Calls a Node-style callback method as a promise: call(sftp, 'readdir', path). */
export function call<T = unknown>(target: object, method: string, ...args: unknown[]): Promise<T> {
  const fn = (target as Record<string, (...a: unknown[]) => void>)[method]
  if (typeof fn !== 'function') return Promise.reject(new Error(`unsupported: ${method}`))
  return new Promise((resolve, reject) => {
    fn.call(target, ...args, (error: Error | null | undefined, result: T) => (error ? reject(error) : resolve(result)))
  })
}

/** A single-quoted shell word. */
export const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

/**
 * `cd` for an interactive shell: OpenSSH for Windows reports SFTP paths as /C:/..., which cmd.exe and PowerShell
 * only accept without the leading slash and in double quotes (cmd.exe has no single quotes).
 */
export const cdCommand = (dir: string): string =>
  /^\/[A-Za-z]:(\/|$)/.test(dir) ? `cd "${dir.slice(1).padEnd(3, '/')}"` : `cd ${quote(dir)}`

/** The part of ssh2's Client the commands need. */
export interface CommandClient {
  exec(command: string, callback: (error: Error | undefined, stream: CommandStream) => void): unknown
}

export interface CommandStream {
  setEncoding(encoding: string): void
  on(event: 'data', listener: (data: string) => void): this
  on(event: 'close', listener: (code: number | null) => void): this
  stderr: { setEncoding(encoding: string): void; on(event: 'data', listener: (data: string) => void): unknown }
  end(input?: string): void
  write(input: string): void
  close(): void
  signal?(name: string): void
}

export interface ExecOptions {
  input?: string
  timeout?: number
  max?: number
}

export interface ExecResult {
  code: number
  out: string
}

/** Runs a command; stdout and stderr are mixed, the output is capped at `max` characters. */
export function exec(client: CommandClient, command: string, options: ExecOptions = {}): Promise<ExecResult> {
  const { input, timeout = 15000, max = 2e6 } = options
  return new Promise((resolve, reject) => {
    client.exec(command, (error, stream) => {
      if (error) return reject(error)
      let out = ''
      const timer = setTimeout(() => {
        stream.close()
        resolve({ code: 124, out })
      }, timeout)
      const add = (data: string) => {
        if (out.length < max) out += data
      }
      stream.setEncoding('utf8')
      stream.stderr.setEncoding('utf8')
      stream.on('data', add)
      stream.stderr.on('data', add)
      stream.on('close', code => {
        clearTimeout(timer)
        resolve({ code: code ?? 0, out })
      })
      stream.end(input)
    })
  })
}

export interface SplitResult extends ExecResult {
  err: string
  cut: boolean
  timeout?: boolean
}

/** Runs a command with stdout and stderr apart: results on one side, errors on the other. */
export function execSplit(client: CommandClient, command: string, options: ExecOptions = {}): Promise<SplitResult> {
  const { input, timeout = 120000, max = 20e6 } = options
  return new Promise((resolve, reject) => {
    client.exec(command, (error, stream) => {
      if (error) return reject(error)
      const result: SplitResult = { code: 0, out: '', err: '', cut: false }
      const timer = setTimeout(() => {
        stream.close()
        resolve({ ...result, code: 124, timeout: true })
      }, timeout)
      stream.setEncoding('utf8')
      stream.stderr.setEncoding('utf8')
      stream.on('data', data => {
        if (result.out.length < max) result.out += data
        else result.cut = true
      })
      stream.stderr.on('data', data => {
        if (result.err.length < 1e6) result.err += data
      })
      stream.on('close', code => {
        clearTimeout(timer)
        resolve({ ...result, code: code ?? 0 })
      })
      stream.end(input)
    })
  })
}

/** The last lines of a command's output, for an error message. */
export const lastLines = (out: string, count = 3): string => out.trim().split('\n').slice(-count).join(' ')

/** Fails with the end of the output when the command did not succeed. */
export function ensureSuccess(result: ExecResult, fallback?: string): void {
  if (result.code !== 0) throw new Error(lastLines(result.out) || fallback || `exit ${result.code}`)
}

export interface Sudo {
  /** what goes before the command: sudo reading the password on stdin, or sudo without a password */
  prefix: string
  /** the saved password followed by a newline, for stdin (never on the command line) */
  input?: string
}

export const sudoWith = (password: string | undefined): Sudo => ({
  prefix: password ? "sudo -S -p ''" : 'sudo -n',
  input: password ? password + '\n' : undefined,
})

/** The command as root: directly when already root, through sudo otherwise. */
export const asRoot = (command: string, sudo: Sudo): string =>
  `if [ "$(id -u)" = 0 ]; then ${command}; else ${sudo.prefix} ${command}; fi`

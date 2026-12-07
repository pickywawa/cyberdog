// The command-line tools of the vaults (op, bw, aws, ksm, pwsh): found in known places only, run without a shell,
// and never allowed to print an error that could hold a secret.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fail } from './vault-values'

export type RunCLI = (file: string, args: string[], env: NodeJS.ProcessEnv) => Promise<string>

const TOOLS: Record<string, string> = { onepassword: 'op', aws: 'aws', keeper: 'ksm', rdm: 'pwsh' }

/** the folders searched for a tool */
function searchPath(): string[] {
  const listed = (process.env.PATH || '').split(path.delimiter)
  return process.platform === 'win32' ? listed : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', ...listed]
}

const isFile = (file: string): boolean => {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

/** the tool of a provider: the one configured (an absolute path to it), or the first found */
export function cliExecutable(provider: string, configured?: string): string {
  const name = TOOLS[provider] ?? 'bw'
  if (configured) {
    const base = path.basename(configured).toLowerCase()
    if (!path.isAbsolute(configured) || ![name, name + '.exe', name + '.cmd'].includes(base)) fail('cli')
    // .cmd would require a command shell; use a native executable instead.
    if (configured.toLowerCase().endsWith('.cmd')) fail('cli')
    return configured
  }
  const exe = name + (process.platform === 'win32' ? '.exe' : '')
  const file = searchPath()
    .filter(Boolean)
    .map(dir => path.join(dir, exe))
    .find(isFile)
  return file ?? fail('cli')
}

export const runCLI: RunCLI = (file, args, env) =>
  new Promise((resolve, reject) => {
    const options = { env, timeout: 90000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, shell: false }
    const child = execFile(file, args, options, (error, stdout) => {
      // stderr and command errors may contain secrets. Never propagate them.
      if (error) return reject(new Error('vault.cli_failed'))
      resolve(String(stdout))
    })
    child.stdin?.end()
  })

const LEFT_BEHIND = [
  ...['OP_SERVICE_ACCOUNT_TOKEN', 'OP_CONNECT_TOKEN', 'OP_CONNECT_HOST'],
  ...['BW_SESSION', 'BW_PASSWORD', 'BW_CLIENTSECRET', 'BW_CLIENTID'],
]

/** the environment of a tool: the user's, without any session or token another tool could have left */
export function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (LEFT_BEHIND.includes(k) || /^OP_SESSION/.test(k)) Reflect.deleteProperty(env, k)
  return env
}

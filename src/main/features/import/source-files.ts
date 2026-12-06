// The files of other clients: read safely (size limit, UTF-16), listed, and found per OS. macOS asks the user before an
// app reads another app's container, so the home page scan leaves those folders alone.
import fs from 'node:fs'
import path from 'node:path'

/** what the sources know of this computer */
export interface ImportEnv {
  home: string
  appData: string
  localAppData: string
  programFiles: string
  programFilesX86: string
  platform: string
  localUser: string
  exec(command: string, args: string[]): Promise<string>
  /** the home page scan: other apps' containers are not read */
  scan?: boolean
}

const MAX = 8e6

export function exists(file: string | undefined): boolean {
  try {
    return !!file && fs.existsSync(file)
  } catch {
    return false
  }
}

export function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

/** UTF-16 (regedit, some WinSCP.ini) or UTF-8, 8 MB at most */
export function readText(file: string): string {
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size > MAX) throw new Error('Import exceeds 8 MB')
  const bytes = fs.readFileSync(file)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le')
  return bytes.toString('utf8').replace(/^\uFEFF/, '')
}

/** the files of a folder whose name matches */
export function listDir(dir: string, pattern: RegExp): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter(name => pattern.test(name))
      .map(name => path.join(dir, name))
      .filter(isFile)
  } catch {
    return []
  }
}

export interface FoundFile {
  file: string
  /** the path under the folder walked, with / */
  rel: string
}

function direntsOf(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/** the files under a folder whose name matches, 8 levels deep at most */
export function walk(dir: string, pattern: RegExp, rel = '', depth = 0): FoundFile[] {
  if (depth > 8) return []
  return direntsOf(dir).flatMap(item => {
    const itemRel = rel ? rel + '/' + item.name : item.name
    if (item.isDirectory()) return walk(path.join(dir, item.name), pattern, itemRel, depth + 1)
    return pattern.test(item.name) ? [{ file: path.join(dir, item.name), rel: itemRel }] : []
  })
}

/** the application is installed: in /Applications on macOS, in one of the folders given on Windows */
export function hasApp(env: ImportEnv, mac: string[], windows: string[] = []): boolean {
  const inApplications = (name: string) =>
    exists(path.join('/Applications', name)) || exists(path.join(env.home, 'Applications', name))
  if (env.platform === 'darwin') return mac.some(inApplications)
  return env.platform === 'win32' ? windows.some(dir => exists(dir)) : false
}

/** a file in another app's container on macOS ("Cyberdog would like to access data from other apps") */
export const appContainer = (env: Pick<ImportEnv, 'platform' | 'home'>, file: string): boolean =>
  env.platform === 'darwin' &&
  ['Library/Containers', 'Library/Group Containers'].some(dir =>
    String(file).startsWith(path.join(env.home, dir) + path.sep),
  )

/** the scan of the home page does not read other apps' containers: the source shows as deferred */
export const reachable =
  (env: ImportEnv) =>
  (file: string): boolean =>
    !(env.scan && appContainer(env, file))

/** `reg query <key> /s`, empty when the key does not exist */
export async function regQuery(env: ImportEnv, key: string): Promise<string> {
  try {
    return await env.exec('reg', ['query', key, '/s'])
  } catch {
    return ''
  }
}

/** a "name"=value line of a .reg export, as key=value */
function regValue(line: string): string | null {
  const found = line.match(/^"(.+?)"=(.*)$/)
  if (!found) return null
  let value = found[2] as string
  if (/^dword:/i.test(value)) value = String(parseInt(value.slice(6), 16))
  else
    value = value
      .replace(/^"(.*)"$/, '$1')
      .replace(/\\\\/g, '\\')
      .replace(/\\"/g, '"')
  return `${found[1]}=${value}`
}

/** a .reg export (regedit) -> the INI form `reg query` gives: [Sessions\name] + key=value */
export function regFileToIni(text: string, root: string): string {
  const lines: string[] = []
  for (const line of String(text).split(/\r?\n/)) {
    const header = line.match(/^\[(.+)\]\s*$/)
    const key = header?.[1]
    if (key !== undefined) {
      const inRoot = key.toLowerCase().startsWith(root.toLowerCase() + '\\')
      lines.push(inRoot ? `[Sessions\\${key.slice(root.length + 1)}]` : '[-]')
      continue
    }
    const value = regValue(line)
    if (value) lines.push(value)
  }
  return lines.join('\n')
}

/** a plist as XML (or JSON): as it is when it is XML already, through plutil on macOS otherwise */
export async function readPlist(env: ImportEnv, file: string, format: 'xml1' | 'json' = 'xml1'): Promise<string> {
  const raw = fs.readFileSync(file)
  if (format === 'xml1' && raw.includes('<plist')) return raw.toString('utf8')
  if (env.platform !== 'darwin') return ''
  try {
    return await env.exec('plutil', ['-convert', format, '-o', '-', file])
  } catch {
    return ''
  }
}

/** a path per OS: Windows, macOS, then the others */
export const perOs = (env: ImportEnv, windows: string, mac: string, other: string): string => {
  if (env.platform === 'win32') return windows
  return env.platform === 'darwin' ? mac : other
}

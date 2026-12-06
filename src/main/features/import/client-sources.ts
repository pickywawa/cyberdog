// Where other clients keep their bookmarks, per OS, and how to read them (the readers are in readers/). A source is
// found installed, read automatically when its files are where they usually are, or read from files the user picks.
import fs from 'node:fs'
import path from 'node:path'
import * as readers from './client-import'
import type { Entry } from './client-import'
import {
  appContainer,
  exists,
  hasApp,
  isFile,
  listDir,
  perOs,
  reachable,
  readPlist,
  readText,
  regFileToIni,
  regQuery,
  walk,
  type ImportEnv,
} from './source-files'

export { appContainer, readText, regFileToIni }
export type { ImportEnv }

export interface ReadOptions {
  master?: string
}

type Read = (options?: ReadOptions) => Entry[] | Promise<Entry[]>

/** the files of a source found where they usually are */
export interface Loader {
  file: string
  read: Read
}

export interface Source {
  id: string
  label: string
  os: string[]
  /** its passwords may need a master password */
  master?: boolean
  /** a client whose bookmarks cannot be read (the reason, as a text key) */
  unsupported?: string
  installed?(env: ImportEnv): boolean
  /** installed, but its files are in another app's container: read only when the user opens its import */
  deferred?(env: ImportEnv): boolean
  auto?(env: ImportEnv): Loader | null | Promise<Loader | null>
  pick?: {
    multi?: boolean
    folder?: boolean
    extensions?: string[]
    read(env: ImportEnv, files: string[], options?: ReadOptions): Entry[] | Promise<Entry[]>
  }
}

const WINSCP_KEY = 'HKEY_CURRENT_USER\\Software\\Martin Prikryl\\WinSCP 2'
const PUTTY_KEY = 'HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions'
const MOBA_KEY = 'HKEY_CURRENT_USER\\Software\\Mobatek\\MobaXterm'

const duckDirs = (env: ImportEnv): string[] =>
  env.platform === 'win32'
    ? [path.join(env.appData, 'Cyberduck', 'Bookmarks')]
    : [
        path.join(env.home, 'Library/Application Support/duck/Bookmarks'),
        path.join(env.home, 'Library/Group Containers/G69SCX94XU.duck/Library/Application Support/duck/Bookmarks'),
      ]
const filezillaFile = (env: ImportEnv): string =>
  env.platform === 'win32'
    ? path.join(env.appData, 'FileZilla', 'sitemanager.xml')
    : path.join(env.home, '.config/filezilla/sitemanager.xml')
const mobaFiles = (env: ImportEnv): string[] => [
  path.join(env.appData, 'MobaXterm', 'MobaXterm.ini'),
  path.join(env.home, 'Documents', 'MobaXterm', 'MobaXterm.ini'),
]
const rcloneFile = (env: ImportEnv): string =>
  process.env.RCLONE_CONFIG ||
  (env.platform === 'win32'
    ? path.join(env.appData, 'rclone', 'rclone.conf')
    : path.join(env.home, '.config/rclone/rclone.conf'))
const crtDir = (env: ImportEnv): string =>
  perOs(
    env,
    path.join(env.appData, 'VanDyke', 'Config', 'Sessions'),
    path.join(env.home, 'Library/Application Support/VanDyke/SecureCRT/Config/Sessions'),
    path.join(env.home, '.vandyke/SecureCRT/Config/Sessions'),
  )
const tabbyFile = (env: ImportEnv): string =>
  perOs(
    env,
    path.join(env.appData, 'tabby', 'config.yaml'),
    path.join(env.home, 'Library/Application Support/tabby/config.yaml'),
    path.join(env.home, '.config/tabby/config.yaml'),
  )
const transmitDir = (env: ImportEnv): string => path.join(env.home, 'Library/Application Support/Transmit/Metadata')
const transmitStores = (env: ImportEnv): string[] => [
  path.join(
    env.home,
    'Library/Containers/com.panic.transmit.mas/Data/Library/Application Support/Transmit/Connections.transmitstore',
  ),
  path.join(env.home, 'Library/Application Support/Transmit/Connections.transmitstore'),
]
const websshDb = (env: ImportEnv): string =>
  path.join(env.home, 'Library/Containers/com.itimeteo.webssh/Data/Library/Application Support/webssh.db')
const vscodeSettings = (env: ImportEnv): string =>
  perOs(
    env,
    path.join(env.appData, 'Code', 'User', 'settings.json'),
    path.join(env.home, 'Library/Application Support/Code/User/settings.json'),
    path.join(env.home, '.config/Code/User/settings.json'),
  )

/** remote.SSH.configFile when VS Code points at another file, ~/.ssh/config otherwise */
function sshConfigFile(env: ImportEnv): string {
  try {
    const found = readText(vscodeSettings(env)).match(/"remote\.SSH\.configFile"\s*:\s*"((?:[^"\\]|\\.)*)"/)
    const file = found ? (JSON.parse(`"${found[1]}"`) as string).replace(/^~(?=$|[\\/])/, env.home) : ''
    if (path.isAbsolute(file)) return file
  } catch {
    // no VS Code settings
  }
  return path.join(env.home, '.ssh', 'config')
}

const fileLoader = (file: string, parse: (text: string, options?: ReadOptions) => Entry[]): Loader | null =>
  isFile(file) ? { file, read: options => parse(readText(file), options) } : null

async function readDucks(env: ImportEnv, files: string[]): Promise<Entry[]> {
  const entries: Entry[] = []
  for (const file of files) {
    const entry = readers.parseDuck(await readPlist(env, file))
    if (entry) entries.push(entry)
  }
  return entries
}

async function readTransmit(env: ImportEnv, files: string[]): Promise<Entry[]> {
  const dicts: unknown[] = []
  for (const file of files) {
    try {
      dicts.push(JSON.parse(await readPlist(env, file, 'json')))
    } catch {
      // not a favorite
    }
  }
  return readers.transmit(dicts)
}

async function readTransmitStore(env: ImportEnv, file: string): Promise<Entry[]> {
  const xml = await readPlist(env, file)
  return xml ? readers.transmitStore(readers.unarchive(readers.plistXml(xml))) : []
}

/** WebSSH keeps its objects in SQLite: read with the system's sqlite3, read-only */
async function readWebssh(env: ImportEnv, file: string): Promise<Entry[]> {
  if (fs.statSync(file).size > 64e6) throw new Error('Import exceeds 64 MB')
  const query = 'SELECT NSFKey AS key, NSFAttribute AS attribute, NSFValue AS value FROM NSFValues'
  const out = await env.exec('sqlite3', ['-readonly', '-json', file, query])
  return readers.webssh(out.trim() ? JSON.parse(out) : [])
}

function readCrt(dir: string, options?: ReadOptions): Entry[] {
  const files = walk(dir, /\.ini$/i)
    .slice(0, 5000)
    .map(({ file, rel }) => ({ rel, text: readText(file) }))
  return readers.securecrt(files, options)
}

async function winscpLoader(env: ImportEnv): Promise<Loader | null> {
  const file = [path.join(env.appData, 'WinSCP.ini')].find(isFile)
  if (file) return { file, read: () => readers.winscp(readText(file)) }
  const out = await regQuery(env, WINSCP_KEY + '\\Sessions')
  if (!out.trim()) return null
  const read = async () => {
    const security = await regQuery(env, WINSCP_KEY + '\\Configuration\\Security')
    return readers.winscp(readers.regToIni(out, WINSCP_KEY, '') + '\n' + readers.regToIni(security, WINSCP_KEY, ''))
  }
  return { file: WINSCP_KEY, read }
}

/** the passwords of the installed edition live in the registry (key P) */
function mobaxtermLoader(env: ImportEnv): Loader | null {
  const file = mobaFiles(env).find(isFile)
  if (!file) return null
  const read = async (options?: ReadOptions) => {
    const passwords = readers.regToIni(await regQuery(env, MOBA_KEY + '\\P'), MOBA_KEY + '\\P', 'Passwords')
    return readers.mobaxterm(readText(file) + '\n' + passwords, options)
  }
  return { file, read }
}

function transmitLoader(env: ImportEnv): Loader | null {
  const store = transmitStores(env).filter(reachable(env)).find(isFile)
  if (store) return { file: store, read: () => readTransmitStore(env, store) }
  const favorites = listDir(transmitDir(env), /\.favoriteMetadata$/i)
  return favorites.length ? { file: transmitDir(env), read: () => readTransmit(env, favorites) } : null
}

async function puttyLoader(env: ImportEnv): Promise<Loader | null> {
  if (env.platform === 'win32') {
    const out = await regQuery(env, PUTTY_KEY)
    return out.trim()
      ? { file: PUTTY_KEY, read: () => readers.putty(readers.regToIni(out, PUTTY_KEY, 'Sessions')) }
      : null
  }
  const dir = path.join(env.home, '.putty', 'sessions')
  const files = listDir(dir, /./)
  const sessions = () => files.map(file => ({ name: path.basename(file), text: readText(file) }))
  return files.length ? { file: dir, read: () => readers.putty(readers.puttyFiles(sessions())) } : null
}

const websshReachable = (env: ImportEnv): boolean => reachable(env)(websshDb(env)) && isFile(websshDb(env))

export const SOURCES: Source[] = [
  {
    ...{ id: 'cyberduck', label: 'Cyberduck', os: ['darwin', 'win32'] },
    installed: env => hasApp(env, ['Cyberduck.app'], [path.join(env.programFiles, 'Cyberduck')]),
    deferred: env => duckDirs(env).some(dir => !reachable(env)(dir)),
    auto: env => {
      const dir = duckDirs(env)
        .filter(reachable(env))
        .find(found => listDir(found, /\.duck$/i).length)
      return dir ? { file: dir, read: () => readDucks(env, listDir(dir, /\.duck$/i)) } : null
    },
    pick: { multi: true, extensions: ['duck'], read: (env, files) => readDucks(env, files) },
  },
  {
    ...{ id: 'filezilla', label: 'FileZilla', os: ['darwin', 'win32', 'linux'] },
    installed: env =>
      hasApp(env, ['FileZilla.app'], [path.join(env.programFiles, 'FileZilla FTP Client')]) ||
      exists(path.dirname(filezillaFile(env))),
    auto: env => fileLoader(filezillaFile(env), readers.filezilla),
    pick: { extensions: ['xml'], read: (_env, [file]) => readers.filezilla(readText(file as string)) },
  },
  {
    ...{ id: 'winscp', label: 'WinSCP', os: ['win32'] },
    installed: env =>
      hasApp(
        env,
        [],
        [env.programFiles, env.programFilesX86, path.join(env.localAppData, 'Programs')].map(root =>
          path.join(root, 'WinSCP'),
        ),
      ),
    auto: winscpLoader,
    pick: { extensions: ['ini'], read: (_env, [file]) => readers.winscp(readText(file as string)) },
  },
  {
    ...{ id: 'mobaxterm', label: 'MobaXterm', os: ['win32'], master: true },
    installed: env =>
      hasApp(
        env,
        [],
        [env.programFilesX86, env.programFiles].map(root => path.join(root, 'Mobatek', 'MobaXterm')),
      ) || mobaFiles(env).some(isFile),
    auto: mobaxtermLoader,
    pick: {
      extensions: ['ini'],
      read: (_env, [file], options) => readers.mobaxterm(readText(file as string), options),
    },
  },
  {
    ...{ id: 'transmit', label: 'Transmit', os: ['darwin'] },
    installed: env => hasApp(env, ['Transmit.app']),
    deferred: env => transmitStores(env).some(file => !reachable(env)(file)),
    auto: transmitLoader,
    pick: {
      ...{ multi: true, extensions: ['transmitstore', 'favoriteMetadata'] },
      read: async (env, files) =>
        (
          await Promise.all(
            files.map(file =>
              /\.transmitstore$/i.test(file) ? readTransmitStore(env, file) : readTransmit(env, [file]),
            ),
          )
        ).flat(),
    },
  },
  {
    ...{ id: 'webssh', label: 'WebSSH', os: ['darwin'] },
    installed: env => hasApp(env, ['WebSSH.app']) || websshReachable(env),
    deferred: env => !reachable(env)(websshDb(env)),
    auto: env => (websshReachable(env) ? { file: websshDb(env), read: () => readWebssh(env, websshDb(env)) } : null),
    pick: { extensions: ['db'], read: (env, [file]) => readWebssh(env, file as string) },
  },
  {
    ...{ id: 'termius', label: 'Termius', os: ['darwin', 'win32', 'linux'], unsupported: 'termius' },
    installed: env => hasApp(env, ['Termius.app'], [path.join(env.localAppData, 'Programs', 'Termius')]),
  },
  {
    ...{ id: 'rclone', label: 'rclone', os: ['darwin', 'win32', 'linux'], master: true },
    installed: env => isFile(rcloneFile(env)),
    auto: env => fileLoader(rcloneFile(env), readers.rclone),
    pick: { extensions: ['conf'], read: (_env, [file], options) => readers.rclone(readText(file as string), options) },
  },
  {
    ...{ id: 'putty', label: 'PuTTY', os: ['darwin', 'win32', 'linux'] },
    installed: env =>
      hasApp(
        env,
        [],
        [env.programFiles, env.programFilesX86].map(root => path.join(root, 'PuTTY')),
      ) || listDir(path.join(env.home, '.putty', 'sessions'), /./).length > 0,
    auto: puttyLoader,
    pick: {
      extensions: ['reg'],
      read: (_env, [file]) => readers.putty(regFileToIni(readText(file as string), PUTTY_KEY)),
    },
  },
  {
    ...{ id: 'securecrt', label: 'SecureCRT', os: ['darwin', 'win32', 'linux'], master: true },
    installed: env =>
      hasApp(env, ['SecureCRT.app'], [path.join(env.programFiles, 'VanDyke Software', 'SecureCRT')]) ||
      exists(crtDir(env)),
    auto: env => {
      const dir = crtDir(env)
      return walk(dir, /\.ini$/i).length ? { file: dir, read: options => readCrt(dir, options) } : null
    },
    pick: { folder: true, read: (_env, [dir], options) => readCrt(dir as string, options) },
  },
  {
    ...{ id: 'tabby', label: 'Tabby', os: ['darwin', 'win32', 'linux'] },
    installed: env =>
      hasApp(env, ['Tabby.app'], [path.join(env.localAppData, 'Programs', 'Tabby')]) || isFile(tabbyFile(env)),
    auto: env => fileLoader(tabbyFile(env), readers.tabby),
    pick: { extensions: ['yaml', 'yml'], read: (_env, [file]) => readers.tabby(readText(file as string)) },
  },
  {
    ...{ id: 'commanderone', label: 'Commander One', os: ['darwin'], unsupported: 'commanderone' },
    installed: env => hasApp(env, ['Commander One.app', 'Commander One PRO.app']),
  },
  {
    ...{ id: 'sshconfig', label: 'VS Code · SSH config', os: ['darwin', 'win32', 'linux'] },
    installed: env => isFile(sshConfigFile(env)),
    auto: env =>
      fileLoader(sshConfigFile(env), (text, options) =>
        readers.sshConfig(text, { ...options, localUser: env.localUser }),
      ),
    pick: { read: (env, [file]) => readers.sshConfig(readText(file as string), { localUser: env.localUser }) },
  },
]

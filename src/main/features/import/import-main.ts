// Importing servers from other clients: the sources found (home page), the summary of one before import, and the
// import itself. Passwords never reach the interface: the summary only says whether each one was read.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import type { BrowserWindow, Dialog, IpcMain, OpenDialogOptions } from 'electron'
import { SOURCES, type ImportEnv, type Loader, type ReadOptions, type Source } from './client-sources'
import { normalize, serverKey, type ImportDraft, type Normalized } from './import-entry'
import { saveImport, type SavedServer } from './import-save'

export { normalize, serverKey } from './import-entry'

export interface ImportDeps {
  ipcMain: IpcMain
  dialog: Dialog
  getWin(): BrowserWindow | null | undefined
  servers(): SavedServer[]
  groups(): unknown[]
  groupByName(name: string): { id: string } | undefined
  addGroup(name: string): { id: string }
  saveServer(draft: ImportDraft): unknown
  list(): unknown
}

interface PreviewOptions {
  /** choose a file even when the client was found */
  pick?: boolean
  master?: unknown
  /** unlock the same selection again */
  token?: string
}

interface ImportSession {
  token: string
  source: string
  file: string
  read: Loader['read']
  entries?: Normalized[]
}

function localUser(): string {
  try {
    return os.userInfo().username
  } catch {
    return ''
  }
}

const env = (): ImportEnv => ({
  ...{ home: os.homedir(), appData: process.env.APPDATA || '', localAppData: process.env.LOCALAPPDATA || '' },
  programFiles: process.env.ProgramFiles || 'C:\\Program Files',
  programFilesX86: process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  ...{ platform: process.platform, localUser: localUser() },
  exec: (command, args) =>
    new Promise((resolve, reject) =>
      execFile(command, args, { maxBuffer: 64e6, windowsHide: true, timeout: 20000 }, (error, out) =>
        error ? reject(error) : resolve(out),
      ),
    ),
})

const sourcesOf = (found: ImportEnv): Source[] => SOURCES.filter(source => source.os.includes(found.platform))

/** a check of a source that must not stop the scan of the others */
async function attempt<T>(check: () => T | Promise<T>, fallback: T): Promise<T> {
  try {
    return await check()
  } catch {
    return fallback
  }
}

/** the entries of a source as servers, each one once; a locked source says why */
async function load(read: Loader['read'], options: ReadOptions = {}) {
  const user = env()
  try {
    const entries = (await read(options)).map(entry => normalize(entry, user)).filter(entry => entry !== null)
    const seen = new Set<string>()
    return { entries: entries.filter(entry => !seen.has(entry.match) && !!seen.add(entry.match)), locked: undefined }
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'master_required' || code === 'master_wrong') return { entries: [] as Normalized[], locked: code }
    throw error
  }
}

/** one import at a time: the sources the user opened, the summary shown */
class ClientImport {
  /** sources whose import the user opened: macOS already asked for their app container, the home page may count
   * their servers from now on */
  private readonly opened = new Set<string>()
  private readonly sessions = new Map<string, ImportSession>()

  constructor(private readonly deps: ImportDeps) {}

  existing(entry: Normalized): SavedServer | undefined {
    return this.deps.servers().find(server => !server.teamId && serverKey(server) === entry.match)
  }

  async sources() {
    const items: Array<Record<string, unknown> | null> = []
    for (const source of sourcesOf(env())) items.push(await this.describe(source))
    return items.filter(item => item !== null)
  }

  async preview(id: string, options: PreviewOptions = {}) {
    const source = sourcesOf(env()).find(found => found.id === id)
    if (!source || source.unsupported) throw new Error('Unsupported import source')
    if (!options.pick) this.opened.add(id)
    const session = await this.session(source, options)
    if (!session) return null
    const master = typeof options.master === 'string' ? options.master : undefined
    const result = await load(session.read, { master })
    session.entries = result.entries
    const items = result.entries.map((entry, i) => this.summary(entry, i))
    const { token, file } = session
    return { token, id, label: source.label, file, items, locked: result.locked, master: !!source.master }
  }

  async apply(token: string, indices: number[]) {
    const session = this.sessions.get(token)
    if (!session?.entries) throw new Error('Import expired')
    const selected = [...new Set(indices)].map(i => session.entries?.[i]).filter(entry => entry !== undefined)
    const result = await saveImport(this.deps, selected, entry => this.existing(entry))
    this.sessions.delete(token)
    return { servers: this.deps.list(), groups: this.deps.groups(), ...result }
  }

  /** a source on the home page; null when it is neither installed nor can be picked */
  private async describe(source: Source) {
    // no access to other apps' containers until the user opens that import (see source-files.ts)
    const scan = { ...env(), scan: !this.opened.has(source.id) }
    const flags = { pick: !!source.pick, master: !!source.master }
    const installed = await attempt(() => !!source.installed?.(scan), false)
    const loader = await attempt(() => (source.auto ? source.auto(scan) : null), null)
    const deferred = await attempt(() => !loader && installed && !!source.deferred?.(scan), false)
    const base = { id: source.id, label: source.label }
    if (deferred) return { ...base, installed: true, auto: true, deferred: true, ...flags }
    if (!installed && !loader)
      return source.pick || source.unsupported
        ? { ...base, installed: false, pick: !!source.pick, unsupported: source.unsupported }
        : null
    const item = { ...base, installed: true, auto: !!loader, unsupported: source.unsupported, ...flags }
    return loader ? { ...item, ...(await this.counts(loader)) } : item
  }

  /** how many servers the source holds, and how many are not saved yet */
  private async counts(loader: Loader) {
    try {
      const result = await load(loader.read)
      const fresh = result.entries.filter(entry => !this.existing(entry)).length
      return { total: result.entries.length, fresh, locked: result.locked }
    } catch (error) {
      return { error: (error as Error).message }
    }
  }

  /** the selection being summarized, the same again with its token, or a new one (the files found or picked) */
  private async session(source: Source, options: PreviewOptions): Promise<ImportSession | null> {
    const known = options.token ? this.sessions.get(options.token) : undefined
    if (known && known.source === source.id) return known
    const found = env()
    const loader = !options.pick && source.auto ? await source.auto(found) : null
    const picked = loader ?? (await this.pick(source, found))
    if (!picked) return null
    const session = { token: crypto.randomUUID(), source: source.id, ...picked }
    // one summary open at a time
    this.sessions.clear()
    this.sessions.set(session.token, session)
    return session
  }

  /** the files the user picks for a source */
  private async pick(source: Source, found: ImportEnv): Promise<Loader | null> {
    const pick = source.pick
    if (!pick) return null
    const properties: OpenDialogOptions['properties'] = pick.folder
      ? ['openDirectory']
      : ['openFile', ...(pick.multi ? (['multiSelections'] as const) : [])]
    const filters = pick.extensions
      ? [
          { name: source.label, extensions: pick.extensions },
          { name: '*', extensions: ['*'] },
        ]
      : undefined
    const options = { title: source.label, defaultPath: found.home, properties, filters }
    const window = this.deps.getWin()
    const result = await (window
      ? this.deps.dialog.showOpenDialog(window, options)
      : this.deps.dialog.showOpenDialog(options))
    if (result.canceled || !result.filePaths.length) return null
    if (!pick.folder && result.filePaths.some(file => fs.statSync(file).size > 64e6))
      throw new Error('Import exceeds 64 MB')
    const files = result.filePaths
    return { file: files.join(', '), read: readOptions => pick.read(found, files, readOptions) }
  }

  /** a line of the summary: never the password, only whether it was read */
  private summary(entry: Normalized, i: number) {
    const existing = this.existing(entry)
    const { data } = entry
    return {
      ...{ i, name: data.name, group: entry.group, type: data.type || 'ssh', host: data.url || data.host },
      ...{ port: data.port, user: data.user, pw: entry.pw, keyDropped: entry.keyDropped },
      ...{ status: existing ? 'existing' : 'new', existingName: existing?.name },
      via: entry.jumps?.map(jump => this.existing(jump)?.name || jump.data.name),
    }
  }
}

export function register(deps: ImportDeps): void {
  const imports = new ClientImport(deps)
  deps.ipcMain.handle('import:sources', () => imports.sources())
  deps.ipcMain.handle('import:preview', (_event, id: string, options?: PreviewOptions) => imports.preview(id, options))
  deps.ipcMain.handle('import:apply', (_event, token: string, indices: number[]) => imports.apply(token, indices))
}

// Properties of a selection (sizes, link targets) and permissions applied to a whole folder.
import { posix } from 'node:path'
import type { ChmodScope, SelectionInfo } from '@shared/files/types'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import { handle } from '../../core/ipc'
import { call, exec, quote } from '../../core/shell'
import * as permissions from './permissions'
import { fileType, lstat, readdir, S_IFDIR, S_IFLNK, stat } from './sftp'

/** The walk stops there and reports a partial total. */
const MAX_ENTRIES = 200000
const MAX_MS = 30000
const PARALLEL = 8

class SizeWalk {
  readonly info: SelectionInfo = { size: 0, files: 0, dirs: 0, partial: false, links: {} }
  private readonly started = Date.now()

  constructor(private readonly files: FileAccess) {}

  /** The selected items themselves; returns the folders to walk. */
  async top(paths: string[]): Promise<string[]> {
    const folders: string[] = []
    for (const path of paths) {
      const st = await lstat(this.files, path)
      if (fileType(st.mode) === S_IFLNK || st.isSymbolicLink?.()) {
        this.info.links[path] = this.files.readlink
          ? await call<string>(this.files, 'readlink', path).catch(() => '')
          : ''
        this.info.files++
      } else if (st.isDirectory()) folders.push(path)
      else this.add(st.size)
    }
    return folders
  }

  /** Folders are walked a level at a time, a few at once. */
  async walk(folders: string[]): Promise<void> {
    let level = folders
    while (level.length && !this.info.partial) {
      const next: string[] = []
      for (let i = 0; i < level.length && !this.exhausted(); i += PARALLEL)
        await Promise.all(level.slice(i, i + PARALLEL).map(dir => this.readLevel(dir, next)))
      level = next
    }
  }

  private add(size: number | undefined): void {
    this.info.files++
    this.info.size += size || 0
  }

  private exhausted(): boolean {
    const { files, dirs } = this.info
    if (files + dirs > MAX_ENTRIES || Date.now() - this.started > MAX_MS) this.info.partial = true
    return this.info.partial
  }

  private async readLevel(dir: string, next: string[]): Promise<void> {
    try {
      for (const entry of await readdir(this.files, dir)) {
        if (fileType(entry.attrs.mode) !== S_IFDIR) this.add(entry.attrs.size)
        else {
          this.info.dirs++
          next.push(posix.join(dir, entry.filename))
        }
      }
    } catch {
      this.info.partial = true
    }
  }
}

async function selectionInfo(files: FileAccess, paths: string[]): Promise<SelectionInfo> {
  const walk = new SizeWalk(files)
  await walk.walk(await walk.top(paths))
  return walk.info
}

const skips = (scope: ChmodScope, isDir: boolean): boolean => (scope === 'files' ? isDir : scope === 'dirs' && !isDir)

/** Elsewhere than over SSH, the tree is walked; symbolic links are left alone. */
interface ChmodRequest {
  mode: string
  scope: ChmodScope
  owner: number | null
}

async function chmodTree(files: FileAccess, root: string, { mode, scope, owner }: ChmodRequest) {
  const apply = async (path: string, isDir: boolean) => {
    if (skips(scope, isDir)) return
    if (owner != null) await call(files, 'chown', path, owner, (await stat(files, path)).gid)
    await call(files, 'chmod', path, parseInt(mode, 8))
  }
  const walk = async (dir: string): Promise<void> => {
    await apply(dir, true)
    for (const entry of await readdir(files, dir)) {
      const type = fileType(entry.attrs.mode)
      const path = posix.join(dir, entry.filename)
      if (type === S_IFDIR) await walk(path)
      else if (type !== S_IFLNK) await apply(path, false)
    }
  }
  await walk(root)
}

const FIND_TYPES: Record<ChmodScope, string> = { files: '-type f', dirs: '-type d', all: '! -type l' }

export function registerSelectionInfo(ctx: AppContext): void {
  const { connections, t } = ctx
  handle('files:info', (connId, paths) => selectionInfo(connections.files(connId), paths))
  // everything below a folder, only the files or only the folders; owner: a uid to apply too, or null
  // eslint-disable-next-line max-params -- the signature of the IPC contract
  handle('files:chmod-recursive', async (connId, root, mode, scope, owner) => {
    if (!permissions.validMode(mode) || !['all', 'files', 'dirs'].includes(scope)) throw new Error(t('err.permissions'))
    if (owner != null && !permissions.validUid(owner)) throw new Error('invalid')
    const files = connections.files(connId)
    const client = connections.get(connId)?.client
    if (!client) return chmodTree(files, root, { mode, scope, owner })
    // over SSH it is one `find`
    const type = FIND_TYPES[scope]
    const steps = [`find ${quote(root)} ${type} -exec chmod ${mode} {} +`]
    if (owner != null) steps.unshift(`find ${quote(root)} ${type} -exec chown ${owner} {} +`)
    const result = await exec(client, steps.join(' && '), { timeout: 300000 })
    if (result.code !== 0) throw new Error(result.out.trim().split('\n').slice(-2).join(' ') || `exit ${result.code}`)
  })
}

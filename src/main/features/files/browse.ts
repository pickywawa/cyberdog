// The explorer's file operations on a connection: listing, creating, renaming, permissions.
import { posix } from 'node:path'
import type { DirectoryListing, FileAttributes, FileEntry, Ownership, SystemUser } from '@shared/files/types'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import { handle } from '../../core/ipc'
import { call, exec } from '../../core/shell'
import * as sftpNavigation from '../storage/sftp-navigation'
import * as permissions from './permissions'
import { fileType, isDirectory, S_IFDIR, S_IFLNK, stat, type DirEntry } from './sftp'

async function entryOf(files: FileAccess, dir: string, item: DirEntry): Promise<FileEntry> {
  const a = item.attrs
  const isLink = fileType(a.mode) === S_IFLNK
  // a link is shown as a folder when it leads to one
  const isDir = isLink ? await isDirectory(files, posix.join(dir, item.filename)) : fileType(a.mode) === S_IFDIR
  const columns = item.longname.split(/\s+/)
  return {
    name: item.filename,
    size: a.size,
    mtime: a.mtime * 1000,
    mode: a.mode & 0o7777,
    uid: a.uid,
    gid: a.gid,
    owner: columns[2] ?? a.uid,
    group: columns[3] ?? a.gid,
    isDir,
    isLink,
  }
}

/** A folder's entries; a path naming a file lists its folder and selects it. */
async function list(files: FileAccess, dir: string | null, known: boolean): Promise<DirectoryListing> {
  const resolved = await sftpNavigation.resolveDirectory(
    files as unknown as sftpNavigation.Navigable,
    dir ?? '.',
    known,
  )
  const items = (await call<DirEntry[]>(files, 'readdir', resolved.path)).filter(
    f => f.filename !== '.' && f.filename !== '..',
  )
  const entries = await Promise.all(items.map(item => entryOf(files, resolved.path, item)))
  return { path: resolved.path, entries, selected: resolved.selected ?? undefined }
}

async function ownership(ctx: AppContext, connId: string, file: string): Promise<Ownership> {
  const attrs = await stat(ctx.connections.files(connId), file)
  let users: SystemUser[] = []
  try {
    const result = await exec(ctx.connections.shell(connId).client, 'getent passwd 2>/dev/null || cat /etc/passwd', {
      timeout: 10000,
    })
    if (result.code === 0) users = permissions.parseUsers(result.out) as SystemUser[]
  } catch {
    // no shell (storage back-end): the owner is shown as a number
  }
  return { uid: attrs.uid, gid: attrs.gid, mode: attrs.mode & 0o7777, users }
}

export function registerBrowsing(ctx: AppContext): void {
  const { connections, t } = ctx
  const files = (connId: string) => connections.files(connId)
  handle('sftp:list', (connId, dir, known) => list(files(connId), dir, !!known))
  handle('sftp:mkdir', (connId, path) => call(files(connId), 'mkdir', path))
  // flag wx: never overwrite an existing file
  handle('sftp:touch', (connId, path) => call(files(connId), 'writeFile', path, '', { flag: 'wx' }))
  handle('sftp:rename', (connId, from, to) => call(files(connId), 'rename', from, to))
  handle('storage:link', (connId, path, seconds) => {
    const access = files(connId)
    if (!access.link) throw new Error('unsupported')
    return access.link(path, Number(seconds))
  })
  handle('sftp:ownership', (connId, file) => ownership(ctx, connId, file))
  handle('sftp:attributes', async (connId, file, attrs) => {
    try {
      await permissions.applyAttributes(files(connId), file, attrs as Required<FileAttributes>)
    } catch (error) {
      const failure = error as Error & { ownerChanged?: boolean }
      if (failure.ownerChanged) throw new Error(t('perm.partial', { error: failure.message }), { cause: error })
      throw error
    }
  })
  handle('sftp:chmod', (connId, path, value) => {
    if (typeof value !== 'string' || !/^[0-7]{3,4}$/.test(value) || parseInt(value, 8) > 0o7777)
      throw new Error(t('err.permissions'))
    return call(files(connId), 'chmod', path, parseInt(value, 8))
  })
  // 'dir', 'file' or null (nothing there): cyberdog:open in an action's output
  handle('files:kind', (connId, path) =>
    stat(files(connId), path).then(
      st => (st.isDirectory() ? 'dir' : 'file'),
      () => null,
    ),
  )
  handle('files:symlink', (connId, target, link) => {
    const access = files(connId)
    if (!access.symlink) throw new Error('unsupported')
    if (typeof target !== 'string' || !target || typeof link !== 'string' || !link) throw new Error('invalid')
    return call(access, 'symlink', target, link)
  })
}

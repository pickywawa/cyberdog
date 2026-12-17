import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

vi.mock('electron', () => ({ nativeImage: { createFromPath: () => null } }))

const { sftpOver } = await import('../../../src/main/features/storage/sftp-over')
const { DragCache } = await import('../../../src/main/features/files/drag-out')

describe('an upload to a storage that needs the size first', () => {
  it.skipIf(process.platform === 'win32')('stages the file readable by the user alone', async () => {
    let staged = -1
    const be = {
      putFile: async (_p: string, file: string) => void (staged = fs.statSync(file).mode & 0o777),
    }
    const files = sftpOver(be as never)
    await pipeline(Readable.from([Buffer.from('secret')]), files.createWriteStream('/bucket/.env'))
    expect(staged).toBe(0o600)
  })
})

// a server folder: `loop` is a link back to it, which stat follows
describe('dragging a folder out of a server', () => {
  const S_IFDIR = 0o040000
  const tree: Record<string, string[]> = { '/srv/site': ['index.html', 'loop'] }
  const canonical = (p: string) => p.replace(/(\/loop)+$/, '').replace(/\/loop\//g, '/')
  const cb =
    (fn: (...a: any[]) => unknown) =>
    (...args: any[]) => {
      const done = args.pop()
      try {
        done(null, fn(...args))
      } catch (error) {
        done(error)
      }
    }
  const files = {
    stat: cb((p: string) => {
      const dir = canonical(p) in tree
      return { isDirectory: () => dir, size: 10, mode: dir ? S_IFDIR | 0o755 : 0o100644, mtime: 0 }
    }),
    realpath: cb(canonical),
    readdir: cb((p: string) =>
      tree[canonical(p)]!.map(filename => ({ filename, attrs: { mode: 0o100644, size: 10 } })),
    ),
    fastGet: cb((_r: string, local: string) => fs.writeFileSync(local, 'x')),
  }
  const ctx = {
    connections: { files: () => files, get: () => ({}) },
    t: (key: string) => key,
  }

  it('stops on a link that leads back to a parent', async () => {
    const cache = new DragCache(ctx as never)
    await expect(cache.prepare('c1', ['/srv/site'])).rejects.toThrow(/symlink cycle/)
    cache.clear()
  })

  it('still copies a folder without a cycle', async () => {
    tree['/srv/site'] = ['index.html']
    const cache = new DragCache(ctx as never)
    const [copy] = await cache.prepare('c1', ['/srv/site'])
    expect(fs.readdirSync(copy!)).toEqual(['index.html'])
    expect(copy!.startsWith(path.join(os.tmpdir(), 'cyberdog-drag-'))).toBe(true)
    cache.clear()
  })
})

import { describe, expect, it } from 'vitest'
import {
  extOf,
  joinPath,
  parentOf,
  pathSteps,
  permsOf,
  sizeOf,
  sortEntries,
} from '../../../src/renderer/src/features/explorer/file-format'
import { withBit, hasBit } from '../../../src/renderer/src/features/explorer/permission-bits'

const entry = (name: string, isDir = false, size = 0) => ({
  name,
  isDir,
  isLink: false,
  size,
  mtime: 0,
  mode: 0o644,
  uid: 0,
  gid: 0,
  owner: 'root',
  group: 'root',
})

describe('file format', () => {
  it('reads the extension of files only', () => {
    expect(extOf(entry('app.TAR.gz'))).toBe('gz')
    expect(extOf(entry('.bashrc'))).toBe('')
    expect(extOf(entry('site.d', true))).toBe('')
  })

  it('writes permissions and sizes as ls does', () => {
    expect(permsOf({ isDir: true, isLink: false, mode: 0o755 })).toBe('drwxr-xr-x')
    expect(sizeOf(512)).toBe('512 B')
    expect(sizeOf(1536)).toBe('1.5 KB')
  })

  it('puts folders first, then sorts by the column', () => {
    const sorted = sortEntries([entry('b', false, 1), entry('z', true), entry('a', false, 9)], { key: 'size', dir: -1 })
    expect(sorted.map(e => e.name)).toEqual(['z', 'a', 'b'])
  })

  it('joins and splits paths', () => {
    expect(joinPath('/', 'etc')).toBe('/etc')
    expect(joinPath('/etc', 'hosts')).toBe('/etc/hosts')
    expect(parentOf('/etc')).toBe('/')
    expect(pathSteps('/var/log')).toEqual(['/', '/var', '/var/log'])
  })
})

describe('permission bits', () => {
  it('sets and clears a bit of the octal mode', () => {
    expect(withBit('0644', 0o100, true)).toBe('0744')
    expect(withBit('0755', 0o002, false)).toBe('0755')
    expect(hasBit('4755', 0o4000)).toBe(true)
    expect(hasBit('9', 1)).toBe(false)
  })
})

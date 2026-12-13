import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { isSafeName } from '../../../src/shared/files/file-tools'
import { localPath } from '../../../src/main/features/sync/sync'
import { diskSide, localJoin, sftpSide } from '../../../src/main/features/transfers/transfer-sides'

// A malicious server lists names that would leave the folder a download writes into.
const EVIL = ['../evil', 'a/../../evil', '..', '.', '', 'x\0y']

describe('isSafeName', () => {
  it('accepts ordinary names, dotfiles included', () => {
    for (const name of ['file.txt', '.zshrc', '...', 'a b', 'é']) expect(isSafeName(name, false)).toBe(true)
  })

  it('refuses traversal, separators and NUL', () => {
    for (const name of EVIL) expect(isSafeName(name, false)).toBe(false)
  })

  it('accepts a backslash on Unix but not on Windows', () => {
    expect(isSafeName('a\\b', false)).toBe(true)
    expect(isSafeName('..\\..\\evil.bat', true)).toBe(false)
  })

  it('refuses on Windows the names made of dots and spaces only', () => {
    expect(isSafeName('.. ', true)).toBe(false)
    expect(isSafeName('. .', true)).toBe(false)
    expect(isSafeName('.. ', false)).toBe(true)
  })
})

describe('local paths built from listed names', () => {
  it('joins safe names under the folder', () => {
    expect(localJoin('/tmp/dl', 'a', 'b.txt')).toBe(path.join('/tmp/dl', 'a', 'b.txt'))
    expect(diskSide.join('/tmp/dl', 'x')).toBe(path.join('/tmp/dl', 'x'))
  })

  it('stops instead of writing outside the folder', () => {
    expect(() => diskSide.join('/tmp/dl', '../evil')).toThrow(/Unsafe file name/)
    expect(() => localJoin('/tmp/dl', '..')).toThrow(/Unsafe file name/)
  })

  it('refuses a synchronized path that climbs out of the pair', () => {
    expect(() => localPath('/tmp/pair', 'a/../../evil')).toThrow(/Unsafe file name/)
    expect(localPath('/tmp/pair', 'a/b')).toBe(path.join('/tmp/pair', 'a', 'b'))
  })
})

describe('a server listing', () => {
  const names = ['ok.txt', 'sub', ...EVIL]
  const session = {
    readdir: (_p: string, cb: (e: null, list: unknown[]) => void) =>
      cb(
        null,
        names.map(filename => ({ filename, attrs: { isDirectory: () => filename === 'sub', size: 1 } })),
      ),
  }

  it('drops the names no real server holds', async () => {
    const side = sftpSide(session as never)
    expect(await side.list('/')).toEqual(['ok.txt', 'sub'])
    expect((await side.entries('/')).map(e => e.name)).toEqual(['ok.txt', 'sub'])
  })
})

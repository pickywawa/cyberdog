import { describe, expect, it } from 'vitest'
import { PassThrough } from 'node:stream'
import { sftpSide } from '../../../src/main/features/transfers/transfer-sides'

// ssh2 fchmods every file it writes to the mode it is given, 666 by default, past the server's umask (issue #8).
describe('a file uploaded over SFTP', () => {
  const files: Record<string, number | undefined> = { '/srv/.env': 0o100600, '/srv/deploy.sh': 0o100755 }
  const opened: { path: string; options: any }[] = []
  const session = {
    stat: (p: string, cb: (e: Error | null, st?: object) => void) =>
      p in files ? cb(null, { isDirectory: () => false, size: 1, mode: files[p] }) : cb(new Error('No such file')),
    createWriteStream: (path: string, options: object) => (opened.push({ path, options }), new PassThrough()),
  }
  const side = sftpSide(session as never)

  it('is created rw-r--r--', async () => {
    await side.write('/srv/new.txt')
    expect(opened.at(-1)).toEqual({ path: '/srv/new.txt', options: { mode: 0o644 } })
  })

  it('keeps the mode of the file it overwrites', async () => {
    await side.write('/srv/.env')
    expect(opened.at(-1)?.options).toEqual({ mode: 0o600 })
    await side.write('/srv/deploy.sh')
    expect(opened.at(-1)?.options).toEqual({ mode: 0o755 })
  })

  it('keeps the mode of the part it resumes', async () => {
    await side.write('/srv/.env', 1024)
    expect(opened.at(-1)?.options).toEqual({ flags: 'r+', start: 1024, mode: 0o600 })
  })

  it('falls back to rw-r--r-- when the server gives no mode', async () => {
    files['/srv/bare'] = undefined
    await side.write('/srv/bare')
    expect(opened.at(-1)?.options).toEqual({ mode: 0o644 })
  })
})

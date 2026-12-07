// Terminal logs: what a terminal displays becomes readable text (log-text.ts), written to one file per session that the
// window reads from where it stopped (session-logs.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LogText } from '../../../src/main/features/terminal/log-text'
import { fileLabel, stamp, TerminalLogs } from '../../../src/main/features/terminal/session-logs'

const clean = (...chunks: string[]): string => {
  const text = new LogText()
  return chunks.map(chunk => text.push(chunk)).join('') + text.end()
}

describe('log text', () => {
  it('removes colours, titles and charset changes', () => {
    expect(clean('\x1b]0;user@web: ~\x07\x1b[1;32muser@web\x1b[0m:~$ ls\r\n\x1b(Bfile.txt\r\n')).toBe(
      'user@web:~$ ls\nfile.txt\n',
    )
  })

  it('keeps a sequence cut between two chunks for the next one', () => {
    expect(clean('ok \x1b[3', '1mred\x1b', '[0m done\r\n')).toBe('ok red done\n')
    expect(clean('title \x1b]2;half', ' of it\x07end\r\n')).toBe('title end\n')
  })

  it('replays the line editing of the shell', () => {
    // "lss" typed, one backspace, then the erase to the end of the line
    expect(clean('$ lss\b\x1b[K\r\n')).toBe('$ ls\n')
    // a progress bar redrawn on the same line keeps its last state
    expect(clean('10%\r50%\r100%\r\n')).toBe('100%\n')
    // cursor left twice, insert one blank, then a character over it
    expect(clean('$ ac\x1b[D\x1b[@b\r\n')).toBe('$ abc\n')
    // delete one character under the cursor
    expect(clean('$ abxc\x1b[2D\x1b[P\r\n')).toBe('$ abc\n')
  })

  it('leaves out what full-screen programs draw on the alternate screen', () => {
    expect(clean('$ vim a\r\n\x1b[?1049h\x1b[Hdrawn\x1b[2;1Hlines\x1b[?1049l$ exit\r\n')).toBe('$ vim a\n$ exit\n')
  })

  it('drops other control characters and a malformed escape', () => {
    expect(clean('a\x07b\x00c\x1b\x7fd\r\n')).toBe('abcd\n')
  })

  it('only gives complete lines until the end', () => {
    const text = new LogText()
    expect(text.push('$ prompt')).toBe('')
    expect(text.push(' typed\r\nnext')).toBe('$ prompt typed\n')
    expect(text.end()).toBe('next\n')
  })
})

describe('log files', () => {
  let dir: string
  let changed: string[]
  let logs: TerminalLogs
  const server = { name: 'Web prod / eu', host: 'web.example.com', user: 'deploy' }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-logs-'))
    changed = []
    logs = new TerminalLogs(
      () => dir,
      file => changed.push(file),
      () => new Date(2026, 11, 7, 14, 32, 5),
    )
  })

  afterEach(() => {
    logs.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  /** the writes are asynchronous: until the file holds the text */
  const written = (file: string, text: string) =>
    vi.waitFor(() => expect(fs.readFileSync(file, 'utf8')).toContain(text))

  it('names a file after the server and the time, without overwriting another', () => {
    expect(stamp(new Date(2026, 0, 2, 3, 4, 5))).toBe('2026-01-02_03-04-05')
    expect(fileLabel('Web prod / eu')).toBe('Web-prod-eu')
    expect(fileLabel('../..')).toBe('server')
    const first = logs.start('t1', server)
    const second = logs.start('t2', server)
    expect(path.basename(first)).toBe('Web-prod-eu_2026-12-07_14-32-05.log')
    expect(path.basename(second)).toBe('Web-prod-eu_2026-12-07_14-32-05-2.log')
    expect(logs.start('t1', server)).toBe(first)
    expect(logs.fileOf('t1')).toBe(first)
    if (process.platform !== 'win32') expect(fs.statSync(first).mode & 0o777).toBe(0o600)
  })

  it('writes the clean text and is read from where the window stopped', async () => {
    const file = logs.start('t1', server)
    logs.watch(file)
    logs.write('t1', '\x1b[32m$\x1b[0m uptime\r\n 14:32 up 3 days\r\n')
    await vi.waitFor(() => expect(changed).toContain(file))
    const first = await logs.read(file, 0)
    expect(first.reset).toBe(true)
    expect(first.text).toMatch(/^# Cyberdog · deploy@web\.example\.com · .+\n\n\$ uptime\n 14:32 up 3 days\n$/)
    logs.write('t1', '$ exit')
    logs.stop('t1')
    await written(file, '$ exit')
    const next = await logs.read(file, first.size)
    expect(next).toEqual({ text: '$ exit\n', size: first.size + 7, reset: false })
    expect(logs.fileOf('t1')).toBeNull()
  })

  it('reads the whole file again when it shrank', async () => {
    const file = logs.start('t1', server)
    logs.write('t1', 'old line\r\n')
    logs.stop('t1')
    await written(file, 'old line')
    const { size } = await logs.read(file, 0)
    fs.writeFileSync(file, 'new\n')
    expect(await logs.read(file, size)).toEqual({ text: 'new\n', size: 4, reset: true })
  })

  it.each([
    ['a file outside the folder', () => path.join(os.tmpdir(), 'other.log')],
    ['a file that is not a log', () => path.join(dir, 'notes.txt')],
    ['a path climbing out of the folder', () => path.join(dir, '..', 'x.log')],
    ['no path', () => 42],
  ])('refuses to read %s', async (_label, file) => {
    await expect(logs.read(file(), 0)).rejects.toThrow('invalid')
    expect(() => logs.watch(file())).toThrow('invalid')
  })
})

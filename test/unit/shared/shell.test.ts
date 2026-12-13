import { describe, expect, it } from 'vitest'
import cp from 'node:child_process'
import { cdCommand, cdKeystrokes, shellQuote } from '../../../src/shared/shell'
import { fail, messageOf } from '../../../src/shared/errors'

// what /bin/sh receives as its first argument once the quoted word is parsed (no /bin/sh on Windows: the servers
// these words are for are POSIX)
const echoed = (word: string): string => cp.execFileSync('/bin/sh', ['-c', `printf %s ${word}`]).toString()

describe('shellQuote', () => {
  it.skipIf(process.platform === 'win32').each([
    ['plain', 'nginx.service'],
    ['spaces', 'my file.txt'],
    ['single quotes', "it's"],
    ['command substitution', '$(rm -rf /) `id`'],
    ['separators', 'a; b && c | d > e'],
    ['globs and variables', '* $HOME ~ ?'],
    ['newlines', 'line1\nline2'],
    ['empty', ''],
  ])('keeps %s as one literal argument', (_, value) => {
    expect(echoed(shellQuote(value))).toBe(value)
  })

  it('quotes values that are not strings', () => {
    expect(shellQuote(42)).toBe("'42'")
  })
})

describe('cdCommand', () => {
  it('single-quotes a Unix path', () => {
    expect(cdCommand("/var/www/it's")).toBe(`cd '/var/www/it'\\''s'`)
  })

  it('turns a Windows SFTP path into a double-quoted drive path', () => {
    expect(cdCommand('/C:/Users/My User Name')).toBe('cd "C:/Users/My User Name"')
  })

  it('keeps the root of a Windows drive', () => {
    expect(cdCommand('/D:')).toBe('cd "D:/"')
  })

  it('single-quotes a /C:/ folder of a Unix server that would run a command in double quotes', () => {
    expect(cdCommand('/C:/$(touch x)')).toBe(`cd '/C:/$(touch x)'`)
    expect(cdCommand('/C:/`id`')).toBe("cd '/C:/`id`'")
    expect(cdCommand('/C:/a"; id; "')).toBe(`cd '/C:/a"; id; "'`)
  })
})

describe('cdKeystrokes', () => {
  it('ends with a carriage return, the Enter a Windows console runs a line on', () => {
    expect(cdKeystrokes('/C:/Users/me')).toBe('cd "C:/Users/me"\r')
    expect(cdKeystrokes('/home/me')).toBe("cd '/home/me'\r")
  })
})

describe('errors', () => {
  it('fail throws the code as the message', () => {
    expect(() => fail('vault.locked')).toThrow(new Error('vault.locked'))
  })

  it('messageOf reads Errors and anything else', () => {
    expect(messageOf(new Error('boom'))).toBe('boom')
    expect(messageOf('text')).toBe('text')
    expect(messageOf(404)).toBe('404')
  })
})

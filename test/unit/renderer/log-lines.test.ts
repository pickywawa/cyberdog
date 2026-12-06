import { describe, expect, it } from 'vitest'
import {
  highlightParts,
  levelOfLine,
  lineMatches,
  type ShownLine,
} from '../../../src/renderer/src/features/logs/log-lines'

const guess = (text: string): 'error' | 'info' => (text.includes('error') ? 'error' : 'info')

describe('log lines', () => {
  it('keeps the level of a line, guesses it otherwise, and makes stderr a warning', () => {
    expect(levelOfLine({ m: 'x', lv: 'debug' }, guess)).toBe('debug')
    expect(levelOfLine({ m: 'an error' }, guess)).toBe('error')
    expect(levelOfLine({ m: 'hello', err: true }, guess)).toBe('warn')
    expect(levelOfLine({ m: 'an error', err: true }, guess)).toBe('error')
  })

  it('filters by level and by text in the message or the source', () => {
    const line: ShownLine = { lv: 'warn', m: 'Disk slow', src: 'kernel' }
    expect(lineMatches(line, '', 'all')).toBe(true)
    expect(lineMatches(line, '', 'warn')).toBe(true)
    expect(lineMatches(line, '', 'error')).toBe(false)
    expect(lineMatches(line, 'KERN', 'all')).toBe(true)
    expect(lineMatches(line, 'fast', 'all')).toBe(false)
  })

  it('cuts the text around every occurrence, ignoring case', () => {
    expect(highlightParts('Error: an error', 'error')).toEqual([
      { text: 'Error', mark: true },
      { text: ': an ', mark: false },
      { text: 'error', mark: true },
    ])
    expect(highlightParts('plain', '')).toEqual([{ text: 'plain', mark: false }])
  })
})

import { describe, expect, it } from 'vitest'
import { inlineParts, releaseDate } from '../../../src/renderer/src/features/whats-new/changelog-text'

describe('release notes', () => {
  it('reads bold, code and links, nested in bold too', () => {
    expect(inlineParts('**Sync** of `~/site`, see [#12](https://example.com/12).')).toEqual([
      { kind: 'bold', parts: [{ kind: 'text', text: 'Sync' }] },
      { kind: 'text', text: ' of ' },
      { kind: 'code', text: '~/site' },
      { kind: 'text', text: ', see ' },
      { kind: 'link', text: '#12', url: 'https://example.com/12' },
      { kind: 'text', text: '.' },
    ])
    expect(inlineParts('**the `x` key**')).toEqual([
      {
        kind: 'bold',
        parts: [
          { kind: 'text', text: 'the ' },
          { kind: 'code', text: 'x' },
          { kind: 'text', text: ' key' },
        ],
      },
    ])
  })

  it('writes the date in the language of the interface', () => {
    expect(releaseDate('2026-12-06', 'en')).toBe('December 6, 2026')
    expect(releaseDate('soon', 'en')).toBe('soon')
  })
})

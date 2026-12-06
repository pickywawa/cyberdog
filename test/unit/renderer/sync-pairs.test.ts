import type { SyncPairView } from '@shared/transfers/types'
import { describe, expect, it } from 'vitest'
import {
  changeDetail,
  folderName,
  pairAt,
  runLabel,
  shortPath,
  stateText,
} from '../../../src/renderer/src/features/sync/sync-pairs'

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)

const pair = (id: string, remote: string, extra: Partial<SyncPairView> = {}): SyncPairView => ({
  id,
  serverId: 's',
  local: `/Users/me/${id}`,
  remote,
  state: 'idle',
  pendingDeletes: 0,
  conflicts: 0,
  ...extra,
})

describe('sync pairs', () => {
  it('finds the innermost synchronized folder of a path', () => {
    const pairs = [pair('site', '/var/www'), pair('assets', '/var/www/assets'), pair('root', '/')]
    expect(pairAt(pairs, 's', '/var/www/assets/img')?.id).toBe('assets')
    expect(pairAt(pairs, 's', '/var/www-old')?.id).toBe('root')
    expect(pairAt(pairs, 'other', '/var/www')).toBeUndefined()
  })

  it('shortens long paths around their end', () => {
    expect(shortPath('/short')).toBe('/short')
    const short = shortPath('/Users/me/' + 'x'.repeat(60) + '/site', 20)
    expect(short).toBe('/Users…xxxxxxxxx/site')
    expect(short.endsWith('/site')).toBe(true)
    expect(folderName('C:\\work\\site\\')).toBe('site')
  })

  it('says the state with what is waiting', () => {
    expect(stateText(pair('a', '/', { state: 'error', error: 'gone', conflicts: 2 }), t)).toBe(
      'sync.state.error : gone · sync.conflicts {"n":2}',
    )
  })

  it('details a difference by the side that wins', () => {
    const conflict = {
      rel: 'a.txt',
      kind: 'conflict' as const,
      checked: false,
      reason: 'both',
      local: { size: 2048 },
      remote: { size: 10, mtime: 0 },
    }
    expect(changeDetail(conflict, t)).toBe('sync.r.both · 2.0 KB')
    expect(changeDetail({ rel: 'd', kind: 'delete', checked: true, remote: { dir: true } }, t)).toBe('')
  })

  it('labels the run button', () => {
    expect(runLabel(3, true, t)).toBe('sync.run_watch {"n":3}')
    expect(runLabel(0, true, t)).toBe('sync.start_watch')
  })
})

import type { DbInstance } from '@shared/ops/types'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/renderer/src/i18n', () => ({ t: (key: string) => key }))

const format = await import('../../../src/renderer/src/features/databases/db-format')

const t = (key: string, vars?: Record<string, unknown>): string => (vars ? `${key} ${JSON.stringify(vars)}` : key)

const instance = (extra: Partial<DbInstance> = {}): DbInstance => ({
  id: 'local:postgres:5432',
  engine: 'postgres',
  flavor: 'PostgreSQL',
  source: 'local',
  status: 'running',
  port: 5432,
  login: null,
  ...extra,
})

describe('database format', () => {
  it('tells how Cyberdog connects', () => {
    expect(format.authText('nopass', instance(), t)).toBe('db.auth.peer')
    expect(format.authText('no', instance(), t)).toBe('db.auth.account')
    expect(format.authText('no', instance({ source: 'docker' }), t)).toBe('db.auth.container')
    const login = { user: 'app', database: 'shop', hasPass: true }
    expect(format.authText('no', instance({ login }), t)).toBe('db.auth.login {"user":"app"}')
  })

  it('lists running instances first', () => {
    const stopped = instance({ id: 'a', status: 'stopped' })
    const docker = instance({ id: 'b', source: 'docker' })
    const local = instance({ id: 'c' })
    expect(format.sortInstances([stopped, docker, local]).map(item => item.id)).toEqual(['b', 'c', 'a'])
  })

  it('reads rows by column and writes CSV', () => {
    const table = { columns: ['name', 'size'], rows: [['shop', '42']] }
    expect(format.cellOf(table, ['shop', '42'], 'size')).toBe('42')
    expect(format.cellOf(table, ['shop', '42'], 'owner')).toBeNull()
    expect(format.firstRow({ statement: '', ...table })).toEqual({ name: 'shop', size: '42' })
    expect(format.csvOf(['a', 'b'], [['x,y', null]])).toBe('a,b\n"x,y",')
    expect(format.checkMarks([['t', 'f', 'x']])).toEqual([['✓', '', 'x']])
  })

  it('starts the editor in a useful database', () => {
    expect(format.defaultDatabase(instance(), ['postgres', 'shop'])).toBe('shop')
    expect(format.defaultDatabase(instance({ engine: 'mysql' }), ['mysql', 'sys', 'app'])).toBe('app')
    const login = { user: 'u', database: 'crm', hasPass: false }
    expect(format.defaultDatabase(instance({ login }), ['shop'])).toBe('crm')
  })

  it('reads sessions and Redis pairs', () => {
    expect(format.sessionLevel('postgres', 'active', 120)).toBe('warn')
    expect(format.sessionLevel('postgres', 'idle in transaction', 0)).toBe('warn')
    expect(format.sessionLevel('mysql', 'Query', 1)).toBe('ok')
    expect(format.sessionLevel('mysql', 'Sleep', 1)).toBe('idle')
    expect(format.pairsOf(['f1', 'v1', 'f2', 'v2'])).toEqual([
      ['f1', 'v1'],
      ['f2', 'v2'],
    ])
    expect(format.tableLabel({ schema: 'public', name: 'users' }, 'shop')).toBe('users')
    expect(format.tableLabel({ schema: 'audit', name: 'log' }, 'shop')).toBe('audit.log')
  })
})

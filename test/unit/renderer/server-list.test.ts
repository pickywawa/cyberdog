import type { Group, PublicServer } from '@shared/servers/types'
import { describe, expect, it } from 'vitest'
import { buildServerList, type ServerListInput } from '../../../src/renderer/src/features/servers/server-list'

const server = (id: string, fields: Partial<PublicServer> = {}): PublicServer =>
  ({ id, name: id, host: id + '.example', port: 22, user: 'root', ...fields }) as PublicServer

const input = (fields: Partial<ServerListInput>): ServerListInput => ({
  servers: [],
  groups: [],
  query: '',
  scopes: [],
  labels: { favorites: 'Favorites', noGroup: 'No group', localList: 'This computer', pending: 'Loading' },
  ...fields,
})

const keys = (fields: Partial<ServerListInput>) => buildServerList(input(fields)).map(row => row.key)

describe('buildServerList', () => {
  it('lists favorites first, then groups, then servers without a group', () => {
    const groups: Group[] = [{ id: 'web', name: 'Web' }]
    const servers = [server('a'), server('b', { favorite: true }), server('c', { group: 'web' })]
    expect(keys({ servers, groups })).toEqual(['favorites', 's:b', 'favorites-end', 'g:web', 's:c', 'no-group', 's:a'])
  })

  it('hides the servers of a folded group, except while searching', () => {
    const groups: Group[] = [{ id: 'web', name: 'Web', collapsed: true }]
    const servers = [server('front', { group: 'web' })]
    expect(keys({ servers, groups })).toEqual(['g:web'])
    expect(keys({ servers, groups, query: 'fro' })).toEqual(['g:web', 's:front'])
  })

  it('does not repeat in its group a favorite server already shown in Favorites', () => {
    const groups: Group[] = [{ id: 'web', name: 'Web' }]
    const servers = [server('front', { group: 'web', favorite: true })]
    expect(keys({ servers, groups })).toEqual(['favorites', 's:front', 'favorites-end', 'g:web'])
  })

  it('matches the search on tags and on the group name', () => {
    const groups: Group[] = [{ id: 'db', name: 'Databases' }]
    const servers = [server('a', { tags: ['prod'] }), server('b', { group: 'db' }), server('c')]
    expect(keys({ servers, groups, query: 'PROD' })).toEqual(['no-group', 's:a'])
    expect(keys({ servers, groups, query: 'datab' })).toEqual(['g:db', 's:b'])
  })

  it('says when nothing matches', () => {
    expect(keys({ servers: [server('a')], query: 'zzz' })).toEqual(['no-match'])
  })

  it('lists team servers under their team, and vault servers under their vault', () => {
    const servers = [
      server('mine'),
      server('shared', { teamId: 't1' }),
      server('pinned', { vaultId: 'v1', vaultName: 'Ops' }),
    ]
    const rows = buildServerList(input({ servers, scopes: [{ id: 't1', name: 'Team' }] }))
    expect(rows.map(row => row.key)).toEqual(['local', 's:mine', 'scope:t1', 's:shared', 'vault:v1', 's:pinned'])
  })
})

// What the explorer asks the main process to do with files: the paths it sends are built from the pane's folder and
// the name typed, a cancelled dialog sends nothing, and deleting or extracting is confirmed first.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileEntry } from '@shared/files/types'

const calls: unknown[][] = []
let formAnswer: Record<string, unknown> | null = null
let confirmAnswer = true
const forms: unknown[][] = []

vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    platform: 'linux',
    invoke: async (channel: string, ...args: unknown[]) => {
      calls.push([channel, ...args])
      if (channel === 'sftp:list') return { path: args[1], entries: [] }
      if (channel === 'sftp:download') return '/Users/me/Downloads/a.txt'
      return true
    },
    on: () => () => {},
  },
}))
vi.mock('../../../src/renderer/src/features/explorer/connection', () => ({ connectionId: async () => 'conn-1' }))
vi.mock('../../../src/renderer/src/ui/dialogs/form', () => ({
  formDialog: async (...args: unknown[]) => {
    forms.push(args)
    return formAnswer
  },
}))
vi.mock('../../../src/renderer/src/ui/dialogs/ask', () => ({ confirmChoice: async () => confirmAnswer }))
vi.mock('../../../src/renderer/src/ui/menu/menu', () => ({ openMenu: () => {} }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({ toast: () => {}, toastError: () => {}, hideToast: () => {} }))
vi.mock('../../../src/renderer/src/features/settings/settings-store', () => ({
  useSettings: () => ({ settings: { defaultEditor: 'system' } }),
}))
vi.mock('../../../src/renderer/src/features/explorer/file-clipboard', () => ({
  transferFiles: async (...args: unknown[]) => calls.push(['transfer', ...args.slice(1)]),
}))

const ops = await import('../../../src/renderer/src/features/explorer/file-operations')
const { createPane } = await import('../../../src/renderer/src/features/explorer/pane')

const file = (name: string, isDir = false) => ({ name, isDir, isLink: false, size: 0, mtime: 0 }) as FileEntry
const sent = (channel: string) => calls.filter(call => call[0] === channel)

function pane() {
  const p = createPane({ server: { id: 's1', name: 'web' }, connection: { id: 'conn-1', home: '/home/me' } as never })
  p.path = '/srv/www'
  return p
}

beforeEach(() => {
  calls.length = 0
  forms.length = 0
  formAnswer = null
  confirmAnswer = true
})

describe('new folder, new file, rename', () => {
  it('creates in the folder of the pane, with the name trimmed', async () => {
    formAnswer = { name: '  assets ' }
    await ops.newItem(pane(), 'dir')
    formAnswer = { name: 'index.html' }
    await ops.newItem(pane(), 'file')
    expect(sent('sftp:mkdir')).toEqual([['sftp:mkdir', 'conn-1', '/srv/www/assets']])
    expect(sent('sftp:touch')).toEqual([['sftp:touch', 'conn-1', '/srv/www/index.html']])
  })

  it('sends nothing when the dialog is cancelled or the name left empty', async () => {
    await ops.newItem(pane(), 'dir')
    formAnswer = { name: '   ' }
    await ops.newItem(pane(), 'file')
    expect(calls).toEqual([])
  })

  it('selects the name without its extension and skips an unchanged name', async () => {
    formAnswer = { name: 'site.conf' }
    await ops.renameItem(pane(), file('site.conf'))
    expect(calls).toEqual([])
    const field = (forms[0]?.[1] as Array<{ selectEnd?: number }>)[0]
    expect(field?.selectEnd).toBe(4)
    formAnswer = { name: 'old.conf' }
    await ops.renameItem(pane(), file('site.conf'))
    expect(sent('sftp:rename')).toEqual([['sftp:rename', 'conn-1', '/srv/www/site.conf', '/srv/www/old.conf']])
  })
})

describe('delete, move, extract', () => {
  it('deletes only once confirmed, every path at once', async () => {
    confirmAnswer = false
    await ops.deleteFiles(pane(), [file('a'), file('b')])
    expect(sent('sftp:rm')).toEqual([])
    confirmAnswer = true
    await ops.deleteFiles(pane(), [file('a'), file('b', true)])
    expect(sent('sftp:rm')).toEqual([['sftp:rm', 'conn-1', ['/srv/www/a', '/srv/www/b']]])
    await ops.deleteFiles(pane(), [])
    expect(sent('sftp:rm')).toHaveLength(1)
  })

  it('moves to a folder typed relative or absolute, never onto itself', async () => {
    formAnswer = { dir: 'backup//' }
    await ops.moveTo(pane(), [file('a.txt')])
    formAnswer = { dir: '/tmp/' }
    await ops.moveTo(pane(), [file('a.txt')])
    formAnswer = { dir: '/srv/www' }
    await ops.moveTo(pane(), [file('a.txt')])
    expect(sent('transfer')).toEqual([
      ['transfer', { connId: 'conn-1', paths: ['/srv/www/a.txt'] }, '/srv/www/backup', 'move'],
      ['transfer', { connId: 'conn-1', paths: ['/srv/www/a.txt'] }, '/tmp', 'move'],
    ])
  })

  it('asks before extracting into the current folder, not into a new one', async () => {
    confirmAnswer = false
    await ops.extractArchive(pane(), file('site.tgz'), false)
    expect(sent('sftp:extract')).toEqual([])
    await ops.extractArchive(pane(), file('site.tgz'), true)
    expect(sent('sftp:extract')).toEqual([['sftp:extract', 'conn-1', '/srv/www/site.tgz', true]])
  })

  it('names the archive after the files and compresses them where they are', async () => {
    formAnswer = { name: 'release.zip' }
    await ops.compressItems(pane(), [file('a'), file('b')], 'zip')
    expect(sent('sftp:compress')).toEqual([['sftp:compress', 'conn-1', '/srv/www', ['a', 'b'], 'zip', 'release.zip']])
  })
})

describe('links, downloads, editors', () => {
  it('creates a symbolic link next to the files unless the name is absolute', async () => {
    formAnswer = { name: 'current', target: '/srv/releases/42' }
    await ops.newSymlink(pane())
    formAnswer = { name: '/usr/local/bin/tool', target: '/opt/tool/bin/tool' }
    await ops.newSymlink(pane())
    formAnswer = { name: 'x', target: ' ' }
    await ops.newSymlink(pane())
    expect(sent('files:symlink')).toEqual([
      ['files:symlink', 'conn-1', '/srv/releases/42', '/srv/www/current'],
      ['files:symlink', 'conn-1', '/opt/tool/bin/tool', '/usr/local/bin/tool'],
    ])
  })

  it('downloads the full paths, held when asked', async () => {
    await ops.download(pane(), [file('a.txt'), file('img', true)], true)
    expect(sent('sftp:download')).toEqual([
      ['sftp:download', 'conn-1', ['/srv/www/a.txt', '/srv/www/img'], { hold: true }],
    ])
  })

  it('opens a folder in the pane and a file in the editor of the settings', async () => {
    const p = pane()
    await ops.openEntry(p, file('logs', true))
    expect(p.path).toBe('/srv/www/logs')
    await ops.openEntry(p, file('nginx.conf'))
    expect(sent('sftp:edit')).toEqual([['sftp:edit', 'conn-1', '/srv/www/logs/nginx.conf', undefined]])
  })
})

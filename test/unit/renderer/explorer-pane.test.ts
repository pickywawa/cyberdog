// The explorer's pane: listing a folder (history, errors, the name to select), sorting, and the selection as in a
// file manager (click, Cmd/Ctrl+click, Shift+click, the keyboard cursor, the filter).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileEntry } from '@shared/files/types'

const listings = new Map<string, { path: string; entries: FileEntry[]; selected?: string } | Error>()
const calls: unknown[][] = []
const toasts: string[] = []

vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    invoke: async (channel: string, ...args: unknown[]) => {
      calls.push([channel, ...args])
      const answer = listings.get(String(args[1]))
      if (answer instanceof Error) throw answer
      return answer
    },
    on: () => () => {},
  },
}))
vi.mock('../../../src/renderer/src/features/explorer/connection', () => ({ connectionId: async () => 'conn-1' }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({
  toast: (text: string) => toasts.push(text),
  toastError: (error: Error) => toasts.push(error.message),
}))
vi.mock('../../../src/renderer/src/ui/errors', () => ({ errorText: (error: Error) => error.message }))

const paneModule = await import('../../../src/renderer/src/features/explorer/pane')
const selection = await import('../../../src/renderer/src/features/explorer/selection')
const { createPane, loadPane, goBack, revealPath, sortBy, shownEntries, selectedEntries, fullPath, runOnPane } =
  paneModule

const file = (name: string, isDir = false, size = 0): FileEntry =>
  ({ name, isDir, isLink: false, size, mtime: 0, mode: 0o644, uid: 0, gid: 0 }) as FileEntry

const ENTRIES = [file('b.txt', false, 3), file('etc', true), file('a.log', false, 9), file('c.md', false, 1)]

function pane() {
  return createPane({
    server: { id: 's1', name: 'web' },
    connection: { id: 'conn-1', home: '/home/me' } as never,
  })
}

beforeEach(() => {
  listings.clear()
  calls.length = 0
  toasts.length = 0
  listings.set('/home/me', { path: '/home/me', entries: ENTRIES })
  listings.set('/srv', { path: '/srv', entries: [file('www', true)] })
  listings.set('/var/log', { path: '/var/log', entries: [file('syslog'), file('auth.log')] })
})

describe('loadPane', () => {
  it('lists the home folder first, then keeps the folders left for Back', async () => {
    const p = pane()
    await loadPane(p, null)
    expect(p.path).toBe('/home/me')
    expect(calls[0]).toEqual(['sftp:list', 'conn-1', '/home/me', false])
    await loadPane(p, '/srv')
    expect(p.history).toEqual(['/home/me'])
    await goBack(p)
    expect(p.path).toBe('/home/me')
    expect(p.history).toEqual([])
    // Back lists a folder Cyberdog already knows
    expect(calls.at(-1)).toEqual(['sftp:list', 'conn-1', '/home/me', true])
  })

  it('shows a first failure in the list, and later ones as a message', async () => {
    const p = pane()
    listings.set('/home/me', new Error('Permission denied'))
    await loadPane(p, null)
    expect(p.error).toBe('Permission denied')
    expect(p.loading).toBe(false)
    await loadPane(p, '/srv')
    listings.set('/root', new Error('No access'))
    await loadPane(p, '/root')
    expect(toasts).toEqual(['No access'])
    expect(p.path).toBe('/srv')
  })

  it('clears the selection of the previous folder and selects the file it was asked to reveal', async () => {
    const p = pane()
    await loadPane(p, null)
    selection.selectAll(p)
    await revealPath(p, '/var/log/auth.log')
    expect(p.selection.size).toBe(0)
    expect(p.pendingSelect).toBe('auth.log')
    const row = selection.applyPendingSelection(p)
    expect(shownEntries(p)[row ?? -1]?.name).toBe('auth.log')
    expect(p.pendingSelect).toBeNull()
  })

  it('runs an operation then lists the folder again; a failure becomes a message', async () => {
    const p = pane()
    await loadPane(p, '/srv')
    const before = calls.length
    await runOnPane(p, async id => expect(id).toBe('conn-1'))
    expect(calls.length).toBe(before + 1)
    await runOnPane(p, async () => {
      throw new Error('disk full')
    })
    expect(toasts).toContain('disk full')
  })
})

describe('sorting', () => {
  it('keeps folders first and reverses on a second click', async () => {
    const p = pane()
    await loadPane(p, null)
    expect(shownEntries(p).map(e => e.name)).toEqual(['etc', 'a.log', 'b.txt', 'c.md'])
    sortBy(p, 'size')
    expect(shownEntries(p).map(e => e.name)).toEqual(['etc', 'c.md', 'b.txt', 'a.log'])
    sortBy(p, 'size')
    expect(p.sort).toEqual({ key: 'size', dir: -1 })
    expect(shownEntries(p)[0]?.name).toBe('etc')
    expect(fullPath(p, { name: 'b.txt' })).toBe('/home/me/b.txt')
  })
})

describe('selection', () => {
  const none = { shiftKey: false, metaKey: false, ctrlKey: false }
  const names = (p: ReturnType<typeof pane>) => selectedEntries(p).map(e => e.name)

  it('selects one row, toggles with Cmd/Ctrl and extends with Shift from the anchor', async () => {
    const p = pane()
    await loadPane(p, null)
    selection.clickRow(p, 1, none)
    expect(names(p)).toEqual(['a.log'])
    selection.clickRow(p, 3, { ...none, metaKey: true })
    expect(names(p)).toEqual(['a.log', 'c.md'])
    selection.clickRow(p, 3, { ...none, ctrlKey: true })
    expect(names(p)).toEqual(['a.log'])
    selection.clickRow(p, 1, none)
    selection.clickRow(p, 3, { ...none, shiftKey: true })
    expect(names(p)).toEqual(['a.log', 'b.txt', 'c.md'])
    selection.clickRow(p, 0, { ...none, shiftKey: true })
    expect(names(p)).toEqual(['etc', 'a.log'])
    selection.clickRow(p, 99, none)
    expect(names(p)).toEqual(['etc', 'a.log'])
  })

  it('moves the keyboard cursor within the rows, extending with Shift', async () => {
    const p = pane()
    await loadPane(p, null)
    expect(selection.cursorOf(p)).toBeNull()
    expect(selection.moveCursor(p, -5)).toBe(0)
    expect(selection.moveCursor(p, 2, true)).toBe(2)
    expect(names(p)).toEqual(['etc', 'a.log', 'b.txt'])
    expect(selection.cursorOf(p)).toBe(2)
    expect(selection.moveCursor(p, 50)).toBe(3)
    expect(names(p)).toEqual(['c.md'])
    selection.clearSelection(p)
    expect(selection.cursorOf(p)).toBe(3)
  })

  it('has no cursor in an empty folder', async () => {
    const p = pane()
    listings.set('/empty', { path: '/empty', entries: [] })
    await loadPane(p, '/empty')
    expect(selection.moveCursor(p, 0)).toBeNull()
    expect(selection.applyPendingSelection(p)).toBeNull()
  })

  it('never keeps a row the listing no longer shows', async () => {
    const p = pane()
    await loadPane(p, null)
    selection.selectAll(p)
    p.entries = p.entries.filter(entry => entry.name !== 'b.txt')
    selection.dropHiddenFromSelection(p)
    expect([...p.selection].sort()).toEqual(['a.log', 'c.md', 'etc'])
  })
})

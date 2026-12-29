// The right click in a terminal: its menu, or a direct copy and paste when chosen in the settings (issue #9).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuEntry, MenuItem } from '../../../src/renderer/src/ui/menu/menu'
import type { TerminalPane } from '../../../src/renderer/src/features/terminal/terminal-dock'

const settings = { termRightClickPaste: false }
let menu: MenuEntry[] | null = null
let clipboard = ''

vi.mock('../../../src/renderer/src/services/api', () => ({ isMac: false }))
vi.mock('../../../src/renderer/src/i18n', () => ({ t: (key: string) => key }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({ toast: () => {} }))
vi.mock('../../../src/renderer/src/ui/menu/menu', () => ({
  openMenu: (_x: number, _y: number, items: MenuEntry[]) => (menu = items),
}))
vi.mock('../../../src/renderer/src/features/settings/settings-store', () => ({ useSettings: () => ({ settings }) }))
vi.mock('../../../src/renderer/src/features/terminal/terminal-dock', () => ({ findInTerminal: () => {} }))
vi.stubGlobal('navigator', {
  clipboard: { readText: async () => clipboard, writeText: async (text: string) => void (clipboard = text) },
})

const { rightClick } = await import('../../../src/renderer/src/features/terminal/terminal-clipboard')

function terminal({ selection = '', mouse = 'none', closed = false } = {}) {
  const pasted: string[] = []
  const term = {
    modes: { mouseTrackingMode: mouse },
    getSelection: () => selection,
    hasSelection: () => !!selection,
    clearSelection: () => (selection = ''),
    paste: (text: string) => pasted.push(text),
    focus: () => {},
  }
  return { pane: { term, closed } as unknown as TerminalPane, pasted }
}

async function click(pane: TerminalPane, shiftKey = false): Promise<void> {
  const event = { shiftKey, clientX: 1, clientY: 1, preventDefault: () => {}, stopPropagation: () => {} }
  rightClick(pane, event as unknown as MouseEvent)
  await new Promise(resolve => setTimeout(resolve, 5))
}

const item = (label: string) => menu?.find((entry): entry is MenuItem => entry !== '-' && entry.label === label)

beforeEach(() => {
  settings.termRightClickPaste = false
  menu = null
  clipboard = 'from elsewhere'
})

describe('the right click in a terminal', () => {
  it('opens a menu that copies only a selection and pastes only in an open session', async () => {
    await click(terminal().pane)
    expect(item('ctx.copy')).toMatchObject({ disabled: true, hint: 'Ctrl+Shift+C' })
    expect(item('ctx.paste')).toMatchObject({ disabled: false, hint: 'Ctrl+Shift+V' })
    await click(terminal({ selection: 'uptime', closed: true }).pane)
    expect(item('ctx.copy')?.disabled).toBe(false)
    expect(item('ctx.paste')?.disabled).toBe(true)
    expect(clipboard).toBe('from elsewhere')
  })

  it('copies the selection then pastes, without a menu, when chosen', async () => {
    settings.termRightClickPaste = true
    const { pane, pasted } = terminal({ selection: 'uptime' })
    await click(pane)
    expect(clipboard).toBe('uptime')
    expect(pasted).toEqual([])
    await click(pane)
    expect(pasted).toEqual(['uptime'])
    expect(menu).toBeNull()
  })

  it('pastes nothing in a closed session', async () => {
    settings.termRightClickPaste = true
    const { pane, pasted } = terminal({ closed: true })
    await click(pane)
    expect(pasted).toEqual([])
  })

  it('is left to a program that follows the mouse, unless Shift is held', async () => {
    settings.termRightClickPaste = true
    const { pane, pasted } = terminal({ mouse: 'any' })
    await click(pane)
    expect(pasted).toEqual([])
    await click(pane, true)
    expect(pasted).toEqual(['from elsewhere'])
  })
})

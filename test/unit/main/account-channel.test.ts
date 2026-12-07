// The account, teams, vaults and bastions channels answer only the application's own page: under `npm run dev` too,
// where the dev server's address (ELECTRON_RENDERER_URL) has no trailing slash and the page's own has one.
import { afterEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const handlers = new Map<string, Handler>()

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
}))

const { accountChannel, pageOf } = await import('../../../src/main/features/workspace/account-channel')

function windowAt(url: string) {
  const mainFrame = { url }
  const webContents = { mainFrame }
  return { webContents, event: { sender: webContents, senderFrame: mainFrame } }
}

function call(rendererUrl: string, pageUrl: string, event?: object): unknown {
  vi.stubEnv('ELECTRON_RENDERER_URL', rendererUrl)
  const win = windowAt(pageUrl)
  accountChannel({ window: { current: win } } as never)('teams:status', () => 'ok')
  return handlers.get('teams:status')?.(event ?? win.event)
}

describe('pageOf', () => {
  it('writes the dev server and the built page as the browser does', () => {
    expect(pageOf('http://localhost:5173')).toBe('http://localhost:5173/')
    expect(pageOf('http://localhost:5173/?x=1#y')).toBe('http://localhost:5173/')
    expect(pageOf('file:///Users/me/Cyberdog.app/out/renderer/index.html#tab')).toBe(
      'file:///Users/me/Cyberdog.app/out/renderer/index.html',
    )
    expect(pageOf('file:///C:/Program%20Files/Cyberdog/out/renderer/index.html')).toBe(
      'file:///C:/Program%20Files/Cyberdog/out/renderer/index.html',
    )
    expect(pageOf('not a url')).toBe('')
  })
})

describe('accountChannel', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    handlers.clear()
  })

  it('answers the page of the dev server', () => {
    expect(call('http://localhost:5173', 'http://localhost:5173/')).toBe('ok')
  })

  it('refuses another page, another origin or another frame', () => {
    expect(() => call('http://localhost:5173', 'http://localhost:5173/other.html')).toThrow('access_denied')
    expect(() => call('http://localhost:5173', 'http://localhost:5174/')).toThrow('access_denied')
    const frame = { url: 'http://localhost:5173/' }
    expect(() => call('http://localhost:5173', 'http://localhost:5173/', { sender: {}, senderFrame: frame })).toThrow(
      'access_denied',
    )
  })
})

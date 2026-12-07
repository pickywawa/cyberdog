// The channels of the account, teams, vaults and bastions: they only answer the application's own page.
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { AppContext } from '../../core/app-context'
import * as paths from '../../core/paths'

/** each channel checks its own arguments (they come from the window) */
export type AccountHandler = (...args: never[]) => unknown
export type AccountChannel = (channel: string, handler: AccountHandler) => void

/** a page's address without its query and fragment, written as the browser writes it (the dev server's
 * ELECTRON_RENDERER_URL has no trailing slash, the page's own address has one) */
export function pageOf(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.origin === 'null' ? parsed.protocol + '//' + parsed.pathname : parsed.origin + parsed.pathname
  } catch {
    return ''
  }
}

/** Answers only the main frame of the window, showing the application's own page. */
export function accountChannel(ctx: AppContext): AccountChannel {
  const expected = pageOf(paths.rendererUrl())
  const allowed = (event: IpcMainInvokeEvent): boolean => {
    const win = ctx.window.current
    return (
      !!win &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame &&
      !!expected &&
      pageOf(event.senderFrame.url) === expected
    )
  }
  return (channel, handler) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!allowed(event)) throw new Error('access_denied')
      return (handler as (...values: unknown[]) => unknown)(...args)
    })
}

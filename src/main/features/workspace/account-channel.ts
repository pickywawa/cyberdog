// The channels of the account, teams, vaults and bastions: they only answer the application's own page.
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { AppContext } from '../../core/app-context'
import * as paths from '../../core/paths'

/** each channel checks its own arguments (they come from the window) */
export type AccountHandler = (...args: never[]) => unknown
export type AccountChannel = (channel: string, handler: AccountHandler) => void

/** Answers only the main frame of the window, showing the application's own page. */
export function accountChannel(ctx: AppContext): AccountChannel {
  const expected = paths.rendererUrl().split(/[?#]/)[0]
  const allowed = (event: IpcMainInvokeEvent): boolean => {
    const win = ctx.window.current
    return (
      !!win &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame &&
      event.senderFrame.url.split(/[?#]/)[0] === expected
    )
  }
  return (channel, handler) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!allowed(event)) throw new Error('access_denied')
      return (handler as (...values: unknown[]) => unknown)(...args)
    })
}

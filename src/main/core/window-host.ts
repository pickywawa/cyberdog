// The application window, as the features see it: events go to it while it exists.
import {
  dialog,
  type BrowserWindow,
  type MessageBoxOptions,
  type MessageBoxReturnValue,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue,
} from 'electron'
import type { EventArgs, EventChannel } from '@shared/ipc/contract'

export class WindowHost {
  private window: BrowserWindow | undefined

  attach(window: BrowserWindow): void {
    this.window = window
  }

  /** The window, when it is still open. */
  get current(): BrowserWindow | undefined {
    return this.window && !this.window.isDestroyed() ? this.window : undefined
  }

  // native dialogs, attached to the window when it is open
  showOpenDialog(options: OpenDialogOptions): Promise<OpenDialogReturnValue> {
    const parent = this.current
    return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options)
  }

  showSaveDialog(options: SaveDialogOptions): Promise<SaveDialogReturnValue> {
    const parent = this.current
    return parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options)
  }

  showMessageBox(options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
    const parent = this.current
    return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options)
  }

  send<C extends EventChannel>(channel: C, ...args: EventArgs<C>): void {
    this.current?.webContents.send(channel, ...args)
  }

  /** For the plain JavaScript modules that send events without the contract's types. */
  readonly sendUntyped = (channel: string, ...args: unknown[]): void => {
    this.current?.webContents.send(channel, ...args)
  }
}

// Registers the main process's side of the IPC contract with checked types.
import { ipcMain, type IpcMainEvent } from 'electron'
import type { InvokeArgs, InvokeChannel, InvokeResult, SendArgs, SendChannel } from '@shared/ipc/contract'

export type Handler<C extends InvokeChannel> = (
  ...args: InvokeArgs<C>
) => InvokeResult<C> | Promise<Awaited<InvokeResult<C>>>

/** Answers ipcRenderer.invoke(channel, ...args). */
export function handle<C extends InvokeChannel>(channel: C, handler: Handler<C>): void {
  ipcMain.handle(channel, (_event, ...args) => handler(...(args as InvokeArgs<C>)))
}

/** Receives ipcRenderer.send(channel, ...args); the event gives access to the sender (native drag). */
export function listen<C extends SendChannel>(
  channel: C,
  listener: (event: IpcMainEvent, ...args: SendArgs<C>) => void,
): void {
  ipcMain.on(channel, (event, ...args) => listener(event, ...(args as SendArgs<C>)))
}

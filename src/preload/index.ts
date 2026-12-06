// The only bridge between the sandboxed interface and the main process: window.api.
import { contextBridge, ipcRenderer, webUtils } from 'electron'

/** ipcRenderer prefixes remote errors; the interface shows the main process's own message. */
const REMOTE_PREFIX = /^Error invoking remote method '[^']+': (Error: )?/

const api = {
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> =>
    ipcRenderer.invoke(channel, ...args).catch((error: Error) => {
      throw new Error(error.message.replace(REMOTE_PREFIX, ''))
    }),
  send: (channel: string, ...args: unknown[]): void => ipcRenderer.send(channel, ...args),
  on: (channel: string, listener: (...args: unknown[]) => void): (() => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => listener(...args)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  },
  pathOf: (file: File): string => webUtils.getPathForFile(file),
  platform: process.platform,
  mas: process.argv.includes('--cyberdog-mas'),
}

export type PreloadApi = typeof api

contextBridge.exposeInMainWorld('api', api)

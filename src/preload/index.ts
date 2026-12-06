// The only bridge between the sandboxed interface and the main process: window.api. Only the channels of the IPC
// contract go through; anything else is refused here, before it reaches the main process.
import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { CyberdogApi } from '../shared/ipc/api'
import { EVENT_CHANNELS, INVOKE_CHANNELS, SEND_CHANNELS } from '../shared/ipc/channels'

/** ipcRenderer prefixes remote errors; the interface shows the main process's own message. */
const REMOTE_PREFIX = /^Error invoking remote method '[^']+': (Error: )?/

const allowed = (list: readonly string[]) => {
  const names = new Set(list)
  return (channel: string) => {
    if (!names.has(channel)) throw new Error(`Unknown IPC channel: ${channel}`)
  }
}
const checkInvoke = allowed(INVOKE_CHANNELS)
const checkSend = allowed(SEND_CHANNELS)
const checkEvent = allowed(EVENT_CHANNELS)

const api: CyberdogApi = {
  invoke: (channel, ...args) => {
    checkInvoke(channel)
    return ipcRenderer.invoke(channel, ...args).catch((error: Error) => {
      throw new Error(error.message.replace(REMOTE_PREFIX, ''))
    })
  },
  send: (channel, ...args) => {
    checkSend(channel)
    ipcRenderer.send(channel, ...args)
  },
  on: (channel, listener) => {
    checkEvent(channel)
    const wrapped = (_event: IpcRendererEvent, ...args: unknown[]) => (listener as (...a: unknown[]) => void)(...args)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  },
  pathOf: file => webUtils.getPathForFile(file),
  platform: process.platform,
  mas: process.argv.includes('--cyberdog-mas'),
}

contextBridge.exposeInMainWorld('api', api)

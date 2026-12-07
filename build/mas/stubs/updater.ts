// Mac App Store edition: the App Store delivers the updates.
import { handle } from '../../core/ipc'

export interface Updater {
  setAutoDownload(value: boolean): void
  check(): Promise<void>
}

export function createUpdater(): Updater {
  handle('app:update:status', () => ({ state: 'current' }))
  return { setAutoDownload() {}, check: async () => {} }
}

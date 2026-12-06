// window.api, as the preload exposes it to the interface.
import type {
  EventArgs,
  EventChannel,
  InvokeArgs,
  InvokeChannel,
  InvokeResult,
  SendArgs,
  SendChannel,
} from './contract'

export type Platform = 'darwin' | 'win32' | 'linux' | (string & {})

export interface CyberdogApi {
  invoke<C extends InvokeChannel>(channel: C, ...args: InvokeArgs<C>): Promise<Awaited<InvokeResult<C>>>
  send<C extends SendChannel>(channel: C, ...args: SendArgs<C>): void
  /** Returns the function that stops listening. */
  on<C extends EventChannel>(channel: C, listener: (...args: EventArgs<C>) => void): () => void
  /** The path on this computer of a file dropped on the window. */
  pathOf(file: File): string
  platform: Platform
  /** The Mac App Store edition (sandboxed: no self-update, local terminal, tunnels, accounts). */
  mas: boolean
}

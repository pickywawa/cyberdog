// Mac App Store edition: no local terminal (a sandboxed shell would only see the app container).
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'

export function registerLocalTerminal(_ctx: AppContext): void {
  handle('lterm:available', () => false)
}

// Mac App Store edition: servers are not handed to the Finder (the sandbox cannot run `mount volume`).
import type { AppContext } from '../../core/app-context'

export function registerSystemOpen(_ctx: AppContext): void {}

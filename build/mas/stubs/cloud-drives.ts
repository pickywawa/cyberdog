// Mac App Store edition: no OAuth cloud drives (they need a local loopback listener).
const unavailable = (..._args: unknown[]): never => {
  throw new Error('unavailable')
}

export type DriveType = 'dropbox' | 'onedrive' | 'gdrive'

export const BUILT_IN: Record<string, { clientId: string; clientSecret?: string }> = {}
export const PROVIDERS = {}
export const providerFor = (..._args: unknown[]): never => unavailable()
export const dropbox = unavailable
export const onedrive = unavailable
export const gdrive = unavailable

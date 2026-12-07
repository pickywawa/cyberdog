// Mac App Store edition: no secret vaults (their command-line tools are out of reach of the App Sandbox).
export function createVaults(_deps: unknown): never {
  const unavailable = () => Promise.reject(new Error('access_denied'))
  const vaults = {
    available: false,
    pins: () => [],
    list: () => [],
    resolve: unavailable,
    browse: unavailable,
    preview: unavailable,
    pin: unavailable,
    saveConnector: unavailable,
    unlock: unavailable,
    remove: unavailable,
    unpin() {},
    lock() {},
    fingerprint() {},
  }
  return vaults as never
}

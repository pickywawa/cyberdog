function createVaults() {
  const unavailable = () => Promise.reject(new Error('access_denied'))
  return {
    available: false,
    pins: () => [], list: () => [],
    resolve: unavailable, browse: unavailable, preview: unavailable, pin: unavailable, saveConnector: unavailable, unlock: unavailable, remove: unavailable,
    unpin() {}, lock() {}, fingerprint() {},
  }
}
module.exports = { createVaults }

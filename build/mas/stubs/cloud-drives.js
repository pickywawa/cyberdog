// Mac App Store edition: no OAuth cloud drives (they need a local loopback listener).
const unavailable = () => {
  throw new Error('unavailable')
}
module.exports = {
  BUILT_IN: {},
  PROVIDERS: {},
  providerFor: () => null,
  dropbox: unavailable,
  onedrive: unavailable,
  gdrive: unavailable,
}

// Mac App Store edition: no OAuth sign-in (it needs a local loopback listener).
const unavailable = () => Promise.reject(new Error('unavailable'))
module.exports = { authorize: unavailable, tokenSource: unavailable }

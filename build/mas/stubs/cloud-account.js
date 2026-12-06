// Mac App Store edition: no account, teams or shared servers.
function createCloudAccount() {
  const state = { configured: false, signedIn: false, email: null, teams: [], servers: [], assets: [], invitations: [] }
  const unavailable = () => Promise.reject(new Error('access_denied'))
  return {
    available: false,
    state: () => state,
    init: async () => state,
    refresh: async () => state,
    signIn: unavailable,
    signUp: unavailable,
    verifyCode: unavailable,
    resendCode: unavailable,
    cancelPending: async () => state,
    signOut: async () => state,
    deleteAccount: unavailable,
    getServer: unavailable,
    getRoute: unavailable,
    getRouteForDraft: unavailable,
    getAsset: unavailable,
    saveServer: unavailable,
    saveAsset: unavailable,
    action: unavailable,
    saveCredentials() {
      throw new Error('access_denied')
    },
    localAuth: () => ({}),
    hasPassword: () => false,
    localKey: () => undefined,
    previews: () => [],
  }
}
module.exports = { createCloudAccount, parseInvite: () => null }

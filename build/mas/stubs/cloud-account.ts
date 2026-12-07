// Mac App Store edition: no account, teams or shared servers.
export function createCloudAccount(_deps: unknown): never {
  const state = { configured: false, signedIn: false, email: null, teams: [], servers: [], assets: [], invitations: [] }
  const unavailable = () => Promise.reject(new Error('access_denied'))
  const account = {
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
  return account as never
}

export const parseInvite = (_link: unknown): null => null

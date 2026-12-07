// Dropbox, OneDrive (Microsoft Graph) and Google Drive behind the same backend interface as the other protocols.
// Sign-in is OAuth 2.0 (oauth.ts).
import type { Provider } from './oauth'

export { dropbox } from './drives/dropbox'
export { gdrive } from './drives/gdrive'
export { onedrive } from './drives/onedrive'

export type DriveType = 'dropbox' | 'onedrive' | 'gdrive'

/** Application registrations are the maintainer's to make (public clients, PKCE): fill these in, or let each user
 * enter the client ID of their own application in the server form. Dropbox needs http://localhost:53682/callback
 * registered. */
export const BUILT_IN: Record<DriveType, { clientId: string; clientSecret?: string }> = {
  dropbox: { clientId: '' },
  onedrive: { clientId: '' },
  gdrive: { clientId: '', clientSecret: '' },
}

const microsoft = (tenant?: string): Provider => ({
  authUrl: `https://login.microsoftonline.com/${tenant || 'common'}/oauth2/v2.0/authorize`,
  tokenUrl: `https://login.microsoftonline.com/${tenant || 'common'}/oauth2/v2.0/token`,
  scope: 'Files.ReadWrite offline_access',
  refreshScope: 'Files.ReadWrite offline_access',
})

export const PROVIDERS: Record<DriveType, Provider | ((tenant?: string) => Provider)> = {
  dropbox: {
    authUrl: 'https://www.dropbox.com/oauth2/authorize',
    tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
    scope: '',
    params: { token_access_type: 'offline' },
    port: 53682,
  },
  onedrive: microsoft,
  gdrive: {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/drive',
    params: { access_type: 'offline', prompt: 'consent' },
  },
}

export function providerFor(server: { type: string; tenant?: string }, override?: Partial<Provider>): Provider {
  const provider = PROVIDERS[server.type as DriveType]
  return { ...(typeof provider === 'function' ? provider(server.tenant) : provider), ...override }
}

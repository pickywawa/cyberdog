// Team invitation links (cyberdog://invite/<token>), handed to the account page.
// Not in the Mac App Store edition (build/mas/stubs/invite-links.ts).
import type { App, BrowserWindow } from 'electron'
import type { AccountChannel } from './account-channel'

const INVITE_PREFIX = 'cyberdog://invite/'
const isInvite = (a: unknown): a is string => typeof a === 'string' && a.startsWith(INVITE_PREFIX) && a.length < 200
const inviteFrom = (args: unknown[]): string | undefined => args.find(isInvite)

export interface InviteLinkDeps {
  app: App
  accountIPC: AccountChannel
  send(channel: 'invite:received', link: string): void
  getWindow(): BrowserWindow | null
}

export interface InviteLinks {
  /** the arguments of a second instance (Windows, Linux) */
  fromArgs(argv: string[]): void
}

export function registerInviteLinks({ app, accountIPC, send, getWindow }: InviteLinkDeps): InviteLinks {
  let pendingInvite: string | null = inviteFrom(process.argv) || null
  function receiveInvite(link: string | undefined): void {
    if (!link) return
    const win = getWindow()
    if (!win || win.isDestroyed() || win.webContents.isLoading()) {
      pendingInvite = link
      return
    }
    send('invite:received', link)
    if (win.isMinimized()) win.restore()
    win.focus()
  }
  accountIPC('invite:take', () => {
    const link = pendingInvite
    pendingInvite = null
    return link
  })
  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (isInvite(url)) receiveInvite(url)
  })
  if (app.isPackaged) app.setAsDefaultProtocolClient('cyberdog')
  return { fromArgs: argv => receiveInvite(inviteFrom(argv)) }
}

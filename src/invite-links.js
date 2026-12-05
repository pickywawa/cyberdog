// Team invitation links (cyberdog://invite/<token>), opened by the account UI (workspace/ui/account-ui.js).
// Not in the Mac App Store edition (build/mas/stubs/src/invite-links.js).
const INVITE_PREFIX = 'cyberdog://invite/'
const inviteFrom = args => args.find(a => typeof a === 'string' && a.startsWith(INVITE_PREFIX) && a.length < 200)

exports.register = ({ app, accountIPC, send, getWindow }) => {
  let pendingInvite = inviteFrom(process.argv) || null
  function receiveInvite(link) {
    if (!link) return
    const win = getWindow()
    if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
      send('invite:received', link)
      if (win.isMinimized()) win.restore()
      win.focus()
    } else pendingInvite = link
  }
  accountIPC('invite:take', () => { const link = pendingInvite; pendingInvite = null; return link })
  app.on('open-url', (event, url) => { event.preventDefault(); if (url.startsWith(INVITE_PREFIX) && url.length < 200) receiveInvite(url) })
  if (app.isPackaged) app.setAsDefaultProtocolClient('cyberdog')
  return { fromArgs: argv => receiveInvite(inviteFrom(argv)) }
}

// The account and teams in the workspace: what changes when the account's lists change, and the channels of the
// account page. Team permissions are enforced server-side from the verified account session.
import type { AccountState, CloudServer } from '../cloud/cloud-account'
import type { Conn, ExtensionDeps, Workspace } from './workspace-state'

/** how often open shared connections are checked: a revoked membership cannot keep using them */
const RECHECK = 60000

const sameServer = (s: CloudServer, server: NonNullable<Conn['server']>): boolean =>
  s.id === server.id && s.host === server.host && s.port === server.port && s.user === server.user

/** the account's lists changed: shared servers that are gone (or moved) are disconnected */
export function accountChanged(w: Workspace, state: AccountState): void {
  const { d } = w
  w.sharedAssets = state.assets || []
  w.cloudServers = state.servers.map(s => ({ ...s, teamRole: state.teams.find(t => t.id === s.teamId)?.role }))
  w.endConnections(
    c => !!c.server?.teamId && !w.cloudServers.some(s => sameServer(s, c.server as NonNullable<Conn['server']>)),
  )
  d.send('teams:changed', state)
  d.send('servers:changed', d.list())
  d.send('shared:changed', { groups: d.allGroups(), actions: d.allActions(), paths: d.allPaths() })
}

/** the account page's channels (none for an account stub: available false, build/mas/stubs) */
export function registerAccount(w: Workspace): void {
  const { cloud, d } = w
  if (cloud.available === false) return
  const on = d.accountIPC
  on('account:sign-in', (value: unknown) => cloud.signIn(value))
  on('account:sign-up', (value: unknown) => cloud.signUp(value))
  on('account:verify-code', (value: unknown) => cloud.verifyCode(value))
  on('account:resend-code', () => cloud.resendCode())
  on('account:cancel-pending', () => cloud.cancelPending())
  on('account:sign-out', () => cloud.signOut())
  on('account:delete', () => cloud.deleteAccount())
  on('teams:status', () => cloud.init())
  on('teams:refresh', () => cloud.refresh())
  on('teams:action', (action: string, payload: unknown) => cloud.action(action, payload))
}

/** open shared connections are checked again with the team, one round at a time */
export function recheckSharedConnections(w: Workspace, d: ExtensionDeps): void {
  let checking = false
  const check = async (): Promise<void> => {
    if (checking) return
    checking = true
    try {
      for (const c of d.conns.values()) {
        const id = c.server?.teamId ? c.server.id : undefined
        if (id) await w.cloud.getServer(id).catch(() => c.client?.end())
      }
    } finally {
      checking = false
    }
  }
  setInterval(() => void check(), RECHECK).unref()
}

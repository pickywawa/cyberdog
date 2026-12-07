// The account and teams: the texts of the cloud's errors, who sees the invitation links, and joining from a link.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: unknown[][] = []
const toasts: Array<[string, boolean]> = []
let signedIn = true
let failure: Error | null = null
let formAnswer: Record<string, unknown> | null = null
const opened: string[] = []

vi.mock('../../../src/renderer/src/services/api', () => ({
  api: {
    invoke: async (channel: string, ...args: unknown[]) => {
      calls.push([channel, ...args])
      if (failure) throw failure
      return args[0] === 'invite_link_list' ? [{ id: 'l1', link: 'cyberdog://invite/x', uses: 1 }] : { signedIn }
    },
  },
}))
vi.mock('../../../src/renderer/src/i18n', () => ({ t: (key: string) => key }))
vi.mock('../../../src/renderer/src/ui/dialogs/form', () => ({ formDialog: async () => formAnswer }))
vi.mock('../../../src/renderer/src/ui/toast', () => ({
  toast: (text: string, error = false) => toasts.push([text, error]),
}))
vi.mock('../../../src/renderer/src/features/settings/open-settings', () => ({
  openSettings: (page: string) => opened.push(page),
}))
vi.mock('../../../src/renderer/src/features/workspace/account-store', () => ({
  useAccount: () => ({ account: { signedIn }, show: () => {} }),
}))

const { signInErrorKey, teamErrorKey } = await import('../../../src/renderer/src/features/account/account-errors')
const teams = await import('../../../src/renderer/src/features/account/team-actions')

beforeEach(() => {
  calls.length = 0
  toasts.length = 0
  opened.length = 0
  signedIn = true
  failure = null
  formAnswer = null
})

describe('errors', () => {
  it('gives each known sign-in error its text, any other a generic one', () => {
    expect(signInErrorKey(new Error('invalid_credentials'))).toBe('account.err.invalid_credentials')
    expect(signInErrorKey('otp_expired')).toBe('account.err.otp_expired')
    expect(signInErrorKey(new Error('<html>502 Bad Gateway'))).toBe('account.err.unknown')
  })

  it('reads a refused team action as "denied"', () => {
    expect(teamErrorKey(new Error('admin_required'))).toBe('account.denied')
    expect(teamErrorKey(new Error('already_member'))).toBe('team.already_member')
    expect(teamErrorKey(new Error('boom'))).toBe('account.error')
  })
})

describe('teams', () => {
  const team = (role: string) => ({ id: 't1', name: 'Ops', role }) as never

  it('lists the invitation links only for the owner and the admins', async () => {
    expect(teams.isAdmin(team('owner'))).toBe(true)
    expect(teams.isAdmin(team('member'))).toBe(false)
    expect(await teams.inviteLinks(team('member'))).toEqual([])
    expect(calls).toEqual([])
    expect(await teams.inviteLinks(team('admin'))).toHaveLength(1)
    expect(calls).toEqual([['teams:action', 'invite_link_list', { teamId: 't1' }]])
  })

  it('sends a link received by the app to join its team', async () => {
    await teams.joinFromLink('cyberdog://invite/abc')
    expect(calls).toEqual([['teams:action', 'invite_link_accept', { token: 'cyberdog://invite/abc' }]])
    expect(toasts).toEqual([['team.joined', false]])
  })

  it('asks to sign in first, and sends nothing', async () => {
    signedIn = false
    await teams.joinFromLink('cyberdog://invite/abc')
    expect(calls).toEqual([])
    expect(opened).toEqual(['account'])
  })

  it('sends nothing when no link is typed, and explains a refused one', async () => {
    await teams.joinFromLink()
    expect(calls).toEqual([])
    formAnswer = { link: 'cyberdog://invite/old' }
    failure = new Error('invitation_unavailable')
    await teams.joinFromLink()
    expect(toasts).toEqual([['team.invite_unavailable', true]])
  })
})

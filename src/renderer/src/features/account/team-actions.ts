// The calls of the teams to the Cyberdog cloud, and joining a team from an invitation link (cyberdog://invite/…).
import type { Payload } from '@shared/workspace/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { formDialog } from '../../ui/dialogs/form'
import { toast } from '../../ui/toast'
import { openSettings } from '../settings/open-settings'
import { useAccount, type Account, type Team } from '../workspace/account-store'
import { teamErrorKey } from './account-errors'

export interface TeamMember {
  id: string
  email: string
  role: 'owner' | 'admin' | 'member' | string
  canEditServers?: boolean
}

export interface TeamDetails {
  members?: TeamMember[]
}

export interface InviteLink {
  id: string
  usesLeft: number
  expiresAt: string
}

export const isAdmin = (team: Team): boolean => team.role === 'owner' || team.role === 'admin'

/** An action of the teams answered by the Cyberdog cloud: its answer has the shape the action documents. */
export const teamQuery = async <T>(action: string, payload?: Payload): Promise<T> =>
  (await api.invoke('teams:action', action, payload)) as unknown as T

/** Runs an action of the teams; the account comes back changed. */
export async function teamAction(action: string, payload?: Payload): Promise<Account> {
  const account = useAccount()
  account.show(await api.invoke('teams:action', action, payload))
  return account.account
}

export const teamDetails = (team: Team): Promise<TeamDetails> => teamQuery<TeamDetails>('details', { teamId: team.id })

/** the invitation links still open (only the owner and the admins see them) */
export async function inviteLinks(team: Team): Promise<InviteLink[]> {
  if (!isAdmin(team)) return []
  return teamQuery<InviteLink[]>('invite_link_list', { teamId: team.id })
}

/** Creates a link for 1 to 50 people; it is copied and shown. */
export async function createInviteLink(team: Team): Promise<void> {
  const values = await formDialog(
    t('team.invite_link'),
    [{ name: 'uses', label: t('team.link_uses'), value: '1' }],
    t('team.invite_link'),
  )
  if (!values) return
  const uses = Math.min(50, Math.max(1, parseInt(String(values.uses), 10) || 1))
  const created = (await api.invoke('teams:action', 'invite_link_create', { teamId: team.id, uses })) as {
    link: string
  }
  await navigator.clipboard
    .writeText(created.link)
    .then(() => toast(t('team.link_copied')))
    .catch(() => {})
  await formDialog(
    t('team.invite_link'),
    [{ name: 'link', label: t('team.link_ready'), value: created.link, readOnly: true }],
    t('dialog.close'),
  )
}

/** Joins a team from a link received by the app, or typed by the user. */
export async function joinFromLink(link?: string): Promise<void> {
  if (!useAccount().account.signedIn) {
    toast(t('team.join_signin'), true)
    return openSettings('account')
  }
  const typed = link
    ? null
    : await formDialog(
        t('team.join'),
        [{ name: 'link', label: t('team.link_label'), placeholder: 'cyberdog://invite/…' }],
        t('team.join_ok'),
      )
  const token = link ?? (typed?.link ? String(typed.link) : '')
  if (!token) return
  try {
    await teamAction('invite_link_accept', { token })
    toast(t('team.joined'))
  } catch (error) {
    toast(t(teamErrorKey(error)), true)
  }
}

// The Cyberdog account: signed in or not, its personal space and its teams (servers, groups and actions shared
// through the Cyberdog cloud; local entries stay independent).
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import type { FormField, SelectOption } from '../../ui/dialogs/form'
import type { ServerScope } from '../servers/server-list'

export interface Team {
  id: string
  name: string
  role?: 'owner' | 'admin' | 'member' | string
  canEditServers?: boolean
  [field: string]: unknown
}

/** an invitation to a team, waiting for the user's answer */
export interface Invitation {
  id: string
  name: string
}

export interface Account {
  configured: boolean
  signedIn: boolean
  email: string | null
  personalSpaceId?: string
  teams: Team[]
  invitations?: Invitation[]
  /** waiting for the 6-digit code e-mailed after a sign-up or a sign-in */
  pending?: { kind: 'signup' | 'login' | string; email?: string } | null
  [field: string]: unknown
}

/** An entry that may belong to a team (server, group, action, saved path). */
interface Scoped {
  teamId?: string
}

const SIGNED_OUT: Account = { configured: false, signedIn: false, email: null, teams: [] }

export const useAccount = defineStore('account', () => {
  const account = shallowRef<Account>(SIGNED_OUT)

  const show = (state: unknown): void => {
    account.value = { ...SIGNED_OUT, ...(state as Partial<Account>) }
  }
  api.on('teams:changed', show)

  async function load(): Promise<void> {
    if (__MAS__) return
    show(await api.invoke('teams:status').catch(() => SIGNED_OUT))
  }

  /** the personal space then the teams: the sections of shared servers in the sidebar */
  const scopes = computed<ServerScope[]>(() => [
    ...(account.value.personalSpaceId ? [{ id: account.value.personalSpaceId, name: t('space.personal') }] : []),
    ...account.value.teams,
  ])

  const teamOf = (entry: Scoped): Team | undefined => account.value.teams.find(team => team.id === entry.teamId)

  /** Can the user change the entries of this location? */
  const canWrite = (entry: Scoped): boolean => {
    if (!entry.teamId || entry.teamId === account.value.personalSpaceId) return true
    const team = teamOf(entry)
    return team?.role === 'owner' || !!team?.canEditServers
  }

  /** The "Location" field of a form: this computer, the personal space or a team the user can write to. */
  function locationField(entry?: Scoped | null, preferred = ''): FormField | null {
    const state = account.value
    const options: SelectOption[] = [
      ['', t('space.local')],
      ...(state.signedIn && state.personalSpaceId ? [[state.personalSpaceId, t('space.personal')] as const] : []),
      ...state.teams
        .filter(team => team.role === 'owner' || team.canEditServers || team.id === entry?.teamId)
        .map(team => [team.id, t('space.team', { name: team.name })] as const),
    ]
    if (options.length < 2) return null
    const value = entry?.teamId || preferred
    return {
      name: 'teamId',
      label: t('space.location'),
      type: 'select',
      value: options.some(([id]) => id === value) ? value : '',
      options,
    }
  }

  function scopeName(entry: Scoped): string {
    if (!entry.teamId) return t('space.local')
    if (entry.teamId === account.value.personalSpaceId) return t('space.personal')
    return teamOf(entry)?.name ?? t('team.title')
  }

  /** a shared entry (saved path, action) is offered on this computer, in the personal space and in its own team */
  const visibleWith = (entry: Scoped, server: Scoped): boolean =>
    !entry.teamId || entry.teamId === account.value.personalSpaceId || entry.teamId === server.teamId

  return { account, load, show, scopes, teamOf, canWrite, locationField, scopeName, visibleWith }
})

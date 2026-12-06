// Where the server is kept: this computer, the personal space or a team the user can write to (SSH servers only).
import { computed } from 'vue'
import { t } from '../../i18n'
import { useAccount } from '../workspace/account-store'
import type { EditorState } from './editor-state'
import { editorText } from './editor-texts'

export type ScopeMode = 'local' | 'personal' | 'team'

export function useScope(state: EditorState) {
  const account = useAccount()
  const signedIn = computed(() => account.account.signedIn)
  const personalId = computed(() => account.account.personalSpaceId ?? '')
  const teams = computed(() => account.account.teams.filter(team => team.canEditServers || team.role === 'owner'))

  const mode = computed<ScopeMode>(() => {
    if (!state.teamId) return 'local'
    return state.teamId === personalId.value ? 'personal' : 'team'
  })

  const choices = computed(() => [
    { value: 'local' as const, label: editorText('localLabel'), icon: 'pin', disabled: false },
    {
      value: 'personal' as const,
      label: t('space.personal'),
      icon: 'cloud',
      disabled: !signedIn.value || !personalId.value,
    },
    ...(teams.value.length
      ? [
          {
            value: 'team' as const,
            label: teams.value.length === 1 ? (teams.value[0]?.name ?? '') : editorText('teams'),
            icon: 'users',
            disabled: !signedIn.value,
          },
        ]
      : []),
  ])

  /** another location: the bastion chosen belonged to the previous one */
  function setTeam(teamId: string): void {
    state.teamId = teamId
    state.bastionId = ''
    state.mode = 'direct'
  }

  function setMode(next: ScopeMode): void {
    const ids: Record<ScopeMode, string> = { local: '', personal: personalId.value, team: teams.value[0]?.id ?? '' }
    setTeam(ids[next])
  }

  const name = computed(() => {
    if (mode.value === 'local') return editorText('localLabel')
    if (mode.value === 'personal') return t('space.personal')
    return teams.value.find(team => team.id === state.teamId)?.name ?? editorText('teams')
  })

  return { signedIn, teams, mode, choices, setMode, setTeam, name }
}

export type Scope = ReturnType<typeof useScope>

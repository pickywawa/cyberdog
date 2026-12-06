// The teams page of the account: the team selected, its members and links, and the actions run one at a time.
import type { Payload } from '@shared/workspace/types'
import { computed, ref, shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog } from '../../ui/dialogs/form'
import { useAccount, type Team } from '../workspace/account-store'
import { teamErrorKey } from './account-errors'
import {
  createInviteLink,
  inviteLinks,
  teamAction,
  teamDetails,
  type InviteLink,
  type TeamDetails,
} from './team-actions'

/** one action at a time; its error is shown under the teams */
function useRunner() {
  const busy = ref(false)
  const message = ref('')

  async function run(work: () => Promise<void>): Promise<void> {
    if (busy.value) return
    busy.value = true
    message.value = ''
    try {
      await work()
    } catch (error) {
      message.value = t(teamErrorKey(error))
    } finally {
      busy.value = false
    }
  }

  return { busy, message, run }
}

export function useTeams() {
  const account = useAccount()
  const { busy, message, run } = useRunner()
  const selectedId = ref('')
  const details = shallowRef<TeamDetails | null>(null)
  const links = shallowRef<InviteLink[]>([])

  const selected = computed(() => account.account.teams.find(team => team.id === selectedId.value))

  async function loadDetails(team: Team): Promise<void> {
    details.value = await teamDetails(team)
    links.value = await inviteLinks(team)
  }

  function forget(): void {
    selectedId.value = ''
    details.value = null
    links.value = []
  }

  function select(team: Team): void {
    forget()
    selectedId.value = team.id
    void run(() => loadDetails(team))
  }

  /** an action on the teams: the selected team is read again, or forgotten when it is gone */
  const act = (action: string, payload?: Payload): Promise<void> =>
    run(async () => {
      const state = await teamAction(action, payload)
      const team = state.teams.find(item => item.id === selectedId.value)
      if (team) await loadDetails(team)
      else forget()
    })

  async function askName(action: 'create_team' | 'rename_team', team?: Team): Promise<void> {
    const values = await formDialog(
      t(action === 'create_team' ? 'team.create' : 'team.rename'),
      [{ name: 'name', label: t('team.name'), value: team?.name }],
      t('btn.save'),
    )
    if (values) await act(action, { name: values.name, teamId: team?.id })
  }

  async function confirmAct(label: string, action: string, payload: Payload): Promise<void> {
    if (await confirmChoice(t(label), t('team.confirm'), t(label), t('btn.cancel'))) await act(action, payload)
  }

  const createLink = (team: Team): Promise<void> =>
    run(async () => {
      await createInviteLink(team)
      links.value = await inviteLinks(team)
    })

  const revokeLink = (team: Team, link: InviteLink): Promise<void> =>
    run(async () => {
      await api.invoke('teams:action', 'invite_link_revoke', { teamId: team.id, id: link.id })
      links.value = await inviteLinks(team)
    })

  return { busy, message, selected, details, links, select, act, askName, confirmAct, createLink, revokeLink }
}

export type TeamsView = ReturnType<typeof useTeams>

// The questions of connections through bastions, asked one at a time; the main process can withdraw one.
import { api } from '../../services/api'
import { closeDialog, dialogStack, openDialog } from '../../ui/dialogs/dialogs'
import BastionChallengeDialog from './BastionChallengeDialog.vue'

export interface BastionChallenge {
  id: string
  type: 'trust' | 'prompt' | string
  role: string
  endpoint: string
  fingerprint?: string
  instructions?: string
  prompts?: Array<{ prompt: string; echo?: boolean }>
}

let queue: BastionChallenge[] = []
let active: BastionChallenge | null = null
/** withdrawn by the main process: no answer to send */
let withdrawn = false

async function askNext(): Promise<void> {
  if (active) return
  const challenge = queue.shift()
  if (!challenge) return
  active = challenge
  const answer = await openDialog<{ accept: boolean; responses?: string[] }>(BastionChallengeDialog, { challenge })
  if (!withdrawn) await api.invoke('bastions:respond', challenge.id, answer ?? { accept: false }).catch(() => {})
  active = null
  withdrawn = false
  void askNext()
}

function withdraw(id: string): void {
  queue = queue.filter(challenge => challenge.id !== id)
  if (active?.id !== id) return
  const dialog = dialogStack.find(d => (d.props.challenge as BastionChallenge | undefined)?.id === id)
  withdrawn = true
  if (dialog) closeDialog(dialog, null, true)
}

export function listenToBastionChallenges(): void {
  api.on('bastions:challenge', challenge => {
    queue.push(challenge as unknown as BastionChallenge)
    void askNext()
  })
  api.on('bastions:challenge-closed', ({ id }) => withdraw(id))
}

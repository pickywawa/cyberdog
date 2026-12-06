// A file already exists at the target: the queue asks what to do, one question at a time (several transfers can
// run at once). The last choice is offered first next time.
import type { ConflictAction, ConflictAnswer, ConflictQuestion } from '@shared/transfers/types'
import { api } from '../../services/api'
import { closeDialog, dialogStack, openDialog } from '../../ui/dialogs/dialogs'
import ConflictDialog from './ConflictDialog.vue'

export const CONFLICT_CHOICES: ConflictAction[] = ['overwrite', 'newer', 'size', 'resume', 'rename', 'skip']
const LAST_KEY = 'cyberdog.conflict'

const waiting: ConflictQuestion[] = []
let shown: ConflictQuestion | null = null

/** resuming needs a partial target smaller than the source */
export const usable = (question: ConflictQuestion, choice: ConflictAction): boolean =>
  choice !== 'resume' || (!!question.canResume && (question.target.size ?? 0) < (question.source.size ?? 0))

export function lastChoice(question: ConflictQuestion): ConflictAction {
  const last = localStorage.getItem(LAST_KEY) as ConflictAction | null
  return last && CONFLICT_CHOICES.includes(last) && usable(question, last) ? last : 'overwrite'
}

async function showNext(): Promise<void> {
  const question = shown ? null : waiting.shift()
  if (!question) return
  shown = question
  const answer = await openDialog<ConflictAnswer>(ConflictDialog, { question }, { overlay: true })
  if (shown !== question) return
  const chosen = answer ?? { action: 'cancel' }
  if (chosen.action !== 'cancel') localStorage.setItem(LAST_KEY, chosen.action)
  api.invoke('transfer:conflict-answer', question.id, chosen).catch(() => {})
  shown = null
  void showNext()
}

export function listenToConflicts(): void {
  api.on('transfer:conflict', question => {
    waiting.push(question)
    void showNext()
  })
}

/** closes the question shown for that transfer (it was cancelled, or answered elsewhere) */
function closeShown(): void {
  const dialog = dialogStack.find(open => open.component === ConflictDialog)
  shown = null
  if (dialog) closeDialog(dialog, null, true)
}

/** the transfer does not ask any more: its questions go */
export function dropConflict(jobId: string): void {
  for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i]?.job === jobId) waiting.splice(i, 1)
  if (shown?.job !== jobId) return
  closeShown()
  void showNext()
}

/** "Answer" on a transfer: its question comes first */
export function showConflict(jobId: string): void {
  const index = waiting.findIndex(question => question.job === jobId)
  if (index < 0 || shown?.job === jobId) return
  const [question] = waiting.splice(index, 1)
  if (!question) return
  const current = shown
  if (current) {
    closeShown()
    waiting.unshift(current)
  }
  waiting.unshift(question)
  void showNext()
}

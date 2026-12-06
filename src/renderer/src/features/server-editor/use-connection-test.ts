// "Test connection" before saving: the steps of the route (configuration, bastion, channel, target, SFTP) follow
// the progress the main process reports for this attempt.
import type { ServerDraft } from '@shared/servers/types'
import { onBeforeUnmount, reactive, ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { editorText, hasDirectError } from './editor-texts'

export type StepKey = 'config' | 'bastion' | 'channel' | 'target' | 'sftp'
export type StepState = 'waiting' | 'active' | 'done' | 'failed'

export interface TestStep {
  key: StepKey
  title: string
  text: string
  state: StepState
}

interface Progress {
  attemptId?: string
  phase?: string
  role?: string
  name?: string
  hop?: number
  hops?: number
  code?: string
}

const STEP_TITLES: Record<StepKey, string> = {
  config: 'stepConfig',
  bastion: 'stepBastion',
  channel: 'stepChannel',
  target: 'stepTarget',
  sftp: 'stepSftp',
}

/** A bastion error, translated; a known code of a direct connection has its own text. */
export function bastionError(error: unknown, routed = true): string {
  const message = error instanceof Error ? error.message : String(error)
  const code = message.replace(/^bastion\./, '')
  if (!routed && hasDirectError(code)) return editorText('direct.' + code)
  if (message.startsWith('bastion.')) return t(message)
  return message === 'auth_required' ? t('account.denied') : errorText(error)
}

function stepOf(event: Progress, current?: StepKey): StepKey | undefined {
  const phase = event.phase ?? ''
  if (['closed', 'cancelled'].includes(phase)) return current
  if (['checking_sftp', 'ready'].includes(phase)) return 'sftp'
  if (phase === 'opening_channel') return 'channel'
  if (event.role === 'target') return 'target'
  return event.role === 'bastion' ? 'bastion' : 'config'
}

/** the steps of a route, the earlier ones done when a later one starts */
function useSteps() {
  const steps = ref<TestStep[]>([])

  function advance(key: StepKey | undefined, text: string): void {
    const index = steps.value.findIndex(step => step.key === key)
    const step = steps.value[index]
    if (!step) return
    steps.value.slice(0, index).forEach(before => (before.state = 'done'))
    Object.assign(step, { state: 'active', text })
  }

  const current = (): TestStep | undefined => steps.value.find(step => step.state === 'active')

  function reset(routed: boolean): void {
    const keys: StepKey[] = routed ? ['config', 'bastion', 'channel', 'target', 'sftp'] : ['config', 'target', 'sftp']
    steps.value = keys.map(key => ({
      key,
      title: editorText(key === 'target' && !routed ? 'stepDirect' : STEP_TITLES[key]),
      text: editorText('waiting'),
      state: 'waiting',
    }))
  }

  return { steps, advance, current, reset }
}

export function useConnectionTest() {
  const { steps, advance, current, reset } = useSteps()
  const result = reactive({ shown: false, ok: false, text: '' })
  const running = ref(false)
  let attemptId: string | null = null
  let routed = false

  const off = api.on('bastions:progress', payload => {
    const event = payload as Progress
    if (!attemptId || event.attemptId !== attemptId) return
    const hop =
      event.role === 'bastion' && event.name && (event.hops ?? 0) > 1
        ? `${event.name} (${event.hop}/${event.hops}) · `
        : ''
    const text = event.code ? bastionError(new Error(event.code), routed) : t('bastion.phase_' + event.phase)
    advance(stepOf(event, current()?.key), hop + text)
  })

  async function run(draft: ServerDraft, viaBastion: boolean): Promise<void> {
    running.value = true
    routed = viaBastion
    attemptId = crypto.randomUUID()
    Object.assign(result, { shown: false, ok: false, text: '' })
    reset(routed)
    advance('config', editorText('stepConfig'))
    try {
      await api.invoke('bastions:test', draft, attemptId)
      const done = routed ? t('bastion.test_success') : editorText('testOkDirect')
      advance('sftp', done)
      steps.value.forEach(step => (step.state = 'done'))
      Object.assign(result, { ok: true, text: done })
    } catch (error) {
      const failed = current()
      if (failed) failed.state = 'failed'
      Object.assign(result, { ok: false, text: bastionError(error, routed) })
    } finally {
      Object.assign(result, { shown: true })
      running.value = false
      attemptId = null
    }
  }

  function cancel(): void {
    if (attemptId) api.invoke('bastions:cancel', attemptId).catch(() => {})
  }

  onBeforeUnmount(() => {
    off()
    cancel()
  })

  return { steps, result, running, run, cancel }
}

export type ConnectionTest = ReturnType<typeof useConnectionTest>

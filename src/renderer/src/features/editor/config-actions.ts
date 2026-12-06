// The actions of a configuration file: Test / Reload / Restart, and "Save and apply" (save → test → apply; nothing is
// applied when the test fails). The checker's errors become markers on their lines; the version saved before can be
// put back.
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as configProfiles from '@shared/editor/config-profiles'
import type { ConfigProblem } from '@shared/editor/config-profiles'
import { confirmChoice } from '../../ui/dialogs/ask'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { actionLabel, cft, type ConfigState } from './config-profile'
import { saveFile } from './editor-save'
import { isDirty, type EditorDoc } from './editor-store'
import { loadMonaco, type CodeEditor } from './monaco'

const MARKERS = 'cyberdog-config'

async function invoke(doc: EditorDoc, config: ConfigState, action: string) {
  const id = await connectionId(doc.pane.connection)
  return api.invoke('editor:config', id, doc.path, config.profile.id, action)
}

export async function loadStatus(doc: EditorDoc, config: ConfigState): Promise<void> {
  config.status = false
  try {
    const run = await invoke(doc, config, 'status')
    const [unit, state = ''] = (run.out.trim().split('\n').pop() ?? '').split(/\s+/)
    config.status = run.code === 0 && unit ? { unit, state } : false
  } catch {
    config.status = false
  }
}

/** the problems the checker reported, as markers on their lines */
async function showMarkers(doc: EditorDoc, config: ConfigState, problems: ConfigProblem[]): Promise<void> {
  const monaco = await loadMonaco()
  const { model } = doc
  if (model.isDisposed()) return
  const severity = (problem: ConfigProblem) =>
    problem.severity === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error
  const markers = problems
    .filter(problem => problem.line <= model.getLineCount())
    .map(problem => ({
      startLineNumber: problem.line,
      endLineNumber: problem.line,
      startColumn: 1,
      endColumn: model.getLineMaxColumn(problem.line),
      message: problem.message,
      severity: severity(problem),
      source: config.profile.name,
    }))
  monaco.editor.setModelMarkers(model, MARKERS, markers)
}

function resultTitle(action: string, code: number): string {
  if (action === 'test') return cft(code === 0 ? 'test_ok' : 'test_failed')
  return code === 0
    ? cft('done', { action: actionLabel(action) })
    : cft('action_failed', { action: actionLabel(action), code })
}

/** runs one action; true when it worked */
async function step(doc: EditorDoc, config: ConfigState, action: string): Promise<boolean> {
  const run = await invoke(doc, config, action).catch((error: unknown) => ({ code: -1, out: errorText(error) }))
  const problems = action === 'test' ? configProfiles.problems(run.out, doc.path) : []
  if (action === 'test') await showMarkers(doc, config, problems)
  config.result = { action, code: run.code, out: run.out, problems, title: resultTitle(action, run.code) }
  return run.code === 0
}

/** restarting, "compose up" and reloading sshd are asked first */
function confirmed(config: ConfigState, action: string): Promise<boolean> {
  const name = config.status ? config.status.unit : config.profile.name
  const ask = (message: string) => confirmChoice(actionLabel(action), message, actionLabel(action), t('btn.cancel'))
  if (action === 'restart') return ask(cft('confirm_restart', { name }))
  if (action === 'up') return ask(cft('confirm_up'))
  if (config.profile.careful && action === 'reload') return ask(cft('confirm_ssh'))
  return Promise.resolve(true)
}

/** the actions work on the file saved on the server: unsaved changes are saved first */
async function ready(doc: EditorDoc, config: ConfigState, action: string): Promise<boolean> {
  if (config.busy || !(await confirmed(config, action))) return false
  return !isDirty(doc) || saveFile(doc)
}

export async function runConfigAction(doc: EditorDoc, config: ConfigState, action: string) {
  if (!(await ready(doc, config, action))) return
  Object.assign(config, { busy: action, failed: false })
  const ok = await step(doc, config, action)
  const problems = config.result?.problems.length ?? 0
  Object.assign(config, { busy: null, open: !ok || problems > 0 || config.open, failed: !ok })
  toast(config.result?.title ?? '', !ok)
  if (action !== 'test') void loadStatus(doc, config)
}

/** applies once the test passed; the warnings of the test stay shown */
async function testedApply(doc: EditorDoc, config: ConfigState, apply: string): Promise<boolean> {
  const warnings = config.result?.problems ?? []
  const ok = await step(doc, config, apply)
  if (ok && config.result) config.result.problems = warnings
  return ok
}

/** save → test → apply; a failed test applies nothing and offers the previous version back */
export async function applyConfig(doc: EditorDoc, config: ConfigState): Promise<void> {
  const apply = config.profile.apply
  if (!apply || !(await ready(doc, config, apply))) return
  Object.assign(config, { busy: 'apply', failed: false })
  const ok = (await step(doc, config, 'test')) && (await testedApply(doc, config, apply))
  Object.assign(config, { busy: null, failed: !ok, open: !ok || !!config.result?.problems.length })
  toast(ok ? cft('applied', { action: actionLabel(apply) }) : (config.result?.title ?? ''), !ok)
  void loadStatus(doc, config)
}

/** puts back the content saved before the last save (only the editor's own last save is known) */
export async function rollbackConfig(doc: EditorDoc, config: ConfigState): Promise<void> {
  const previous = doc.previousText
  const message = cft('rollback_confirm', { name: doc.name })
  if (previous == null || !(await confirmChoice(cft('rollback'), message, cft('rollback'), t('btn.cancel')))) return
  doc.model.pushEditOperations([], [{ range: doc.model.getFullModelRange(), text: previous }], () => null)
  if (!(await saveFile(doc))) return
  Object.assign(doc, { previousText: null })
  config.failed = false
  await showMarkers(doc, config, [])
  toast(cft('rolled_back'))
  const reapply = config.profile.apply
  const again = cft('reapply', { action: reapply ? actionLabel(reapply) : '' })
  if (reapply && (await confirmChoice(cft('rollback'), again, actionLabel(reapply), t('btn.cancel'))))
    return applyConfig(doc, config)
  config.result = null
}

/** the cursor on a line the checker named */
export function revealLine(editor: CodeEditor, line: number): void {
  editor.revealLineInCenter(line)
  editor.setPosition({ lineNumber: line, column: 1 })
  editor.focus()
}

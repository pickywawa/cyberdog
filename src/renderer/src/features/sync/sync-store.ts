// Synchronized folders: a folder of this computer kept in sync with a folder of a server, compared with a preview,
// or watched and every change sent. The main process does the work (sync-manager.ts); this only asks and shows.
import type { PublicServer } from '@shared/servers/types'
import type { PaneComparison, SyncPairDraft, SyncPairView } from '@shared/transfers/types'
import { shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { openDialog } from '../../ui/dialogs/dialogs'
import { formDialog, type FormValues } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import { notifyDone } from '../notifications/notify'
import { SyncRuns } from '../notifications/task-ends'
import { allPanes, refreshPane } from '../explorer/pane'
import type { ServerSession } from '../server-tab/server-session'
import { useServers } from '../servers/servers-store'
import { DEFAULT_EXCLUDES, folderName } from './sync-pairs'
import SyncPreviewDialog, { type SyncChoice } from './SyncPreviewDialog.vue'

export const syncPairs = shallowRef<SyncPairView[]>([])

export const pairsOf = (serverId: string): SyncPairView[] => syncPairs.value.filter(pair => pair.serverId === serverId)

/** the synchronizations running: a notification when a long one ends (in the background) */
const runs = new SyncRuns()

function notifyEnded(pairs: SyncPairView[]): void {
  for (const { id, started } of runs.update(pairs, Date.now())) {
    const pair = pairs.find(other => other.id === id)
    if (!pair) continue
    const body =
      pair.state === 'error'
        ? t('notify.sync_failed', { error: pair.error ?? '' })
        : t('notify.sync_done', { n: pair.lastCount ?? 0 })
    notifyDone(t('notify.sync', { name: folderName(pair.local) }), body, started)
  }
}

export function listenToSync(): void {
  api.on('sync:update', pairs => {
    syncPairs.value = pairs
    notifyEnded(pairs)
  })
  api.invoke('sync:list').then(
    pairs => (syncPairs.value = pairs),
    () => {},
  )
}

const toastFailure = (error: unknown): void => toast(errorText(error), true)

/** the panes showing that server's folders, or this computer's, are listed again */
function refreshAfterSync(serverId: string | undefined): void {
  for (const pane of allPanes)
    if (pane.path && !pane.loading && (pane.local || pane.server.id === serverId)) void refreshPane(pane)
}

interface CompareOptions {
  /** watching starts once the differences are applied */
  watch?: boolean
  /** the name of the toast */
  title: string
  serverId: string
}

/** compares (a saved pair, or the two panes of a tab), shows the preview, then applies what is chosen */
export async function compareSync(target: string | PaneComparison, options: CompareOptions): Promise<void> {
  const server = useServers().servers.find(s => s.id === options.serverId)
  const where = (remote: string) => (server ? `${server.name}:` : '') + remote
  const comparing = api.invoke('sync:compare', target)
  comparing.catch(() => {})
  const choice = await openDialog<SyncChoice>(SyncPreviewDialog, { comparing, watch: !!options.watch, where })
  if (!choice) return
  if (choice.rels.length) toast(t('sync.started', { name: options.title }))
  try {
    await api.invoke('sync:apply', choice.token, choice.rels, { watch: !!options.watch })
    refreshAfterSync(options.serverId)
  } catch (error) {
    toastFailure(error)
  }
}

function pairFields(server: PublicServer, remoteDir: string, pair: Partial<SyncPairView> | null) {
  const watch = pair?.id ? !!pair.watch : true
  return [
    {
      name: 'local',
      label: t('sync.local'),
      type: 'folder' as const,
      value: pair?.local ?? '',
      placeholder: t('sync.pick'),
      pick: (current: string) => api.invoke('sync:pick-local', current || undefined),
    },
    { name: 'remote', label: t('sync.remote', { server: server.name }), value: pair?.remote || remoteDir || '/' },
    {
      name: 'mode',
      label: t('sync.mode'),
      type: 'select' as const,
      value: watch ? 'watch' : 'once',
      options: [
        ['watch', t('sync.mode_watch')],
        ['once', t('sync.mode_once')],
      ] as const,
    },
    { name: 'deleteRemote', label: t('sync.delete_remote'), type: 'checkbox' as const, value: !!pair?.deleteRemote },
    {
      name: 'excludes',
      label: t('sync.excludes'),
      value: pair?.excludes ?? DEFAULT_EXCLUDES,
      placeholder: '.git, node_modules, *.log',
    },
  ]
}

const draftOf = (values: FormValues, serverId: string): Omit<SyncPairDraft, 'id' | 'watch'> => ({
  serverId,
  local: String(values.local),
  remote: String(values.remote).trim() || '/',
  deleteRemote: values.deleteRemote === true,
  excludes: String(values.excludes),
})

/** saves the pair, then compares it; watching starts once the first comparison has been reviewed */
async function savePair(draft: Omit<SyncPairDraft, 'id' | 'watch'>, pair: SyncPairView | null, watch: boolean) {
  try {
    const saved = await api.invoke('sync:save', { ...draft, id: pair?.id, watch: watch && !!pair?.watch })
    if (!watch && pair?.watch) await api.invoke('sync:watch', saved.id, false)
    await compareSync(saved.id, { watch, title: folderName(saved.local), serverId: saved.serverId })
  } catch (error) {
    toastFailure(error)
  }
}

/** the form of a pair (a new one at `remoteDir`, or `pair`) */
export async function editPair(server: PublicServer, remoteDir: string, pair: SyncPairView | null = null) {
  let shown: Partial<SyncPairView> | null = pair
  for (;;) {
    const values = await formDialog(
      t(pair ? 'sync.form_edit' : 'sync.form_title'),
      pairFields(server, remoteDir, shown),
      t('sync.compare'),
      {
        wide: true,
      },
    )
    if (!values) return
    const draft = draftOf(values, server.id)
    if (draft.local) return savePair(draft, pair, values.mode === 'watch')
    toast(t('sync.err_local'), true)
    shown = { ...pair, ...draft, watch: values.mode === 'watch' }
  }
}

/** the two panes of a tab: this computer's folder and the server's */
export async function comparePanes(session: ServerSession): Promise<void> {
  const local = session.panes.find(pane => pane.local)
  const remote = session.panes.find(pane => !pane.local)
  if (!local?.path || !remote?.path) return
  const target = {
    serverId: session.server.id,
    remote: remote.path,
    localConn: await connectionId(local.connection),
    localPath: local.path,
  }
  await compareSync(target, { title: folderName(local.path), serverId: session.server.id })
}

export const isWatching = (pair: SyncPairView): boolean =>
  !!pair.watch && pair.state !== 'idle' && pair.state !== 'stopped'

/** watching on (compared first when the pair never ran) or off */
export function toggleWatch(pair: SyncPairView): void {
  const on = !isWatching(pair)
  if (on && !pair.lastSync)
    void compareSync(pair.id, { watch: true, title: folderName(pair.local), serverId: pair.serverId })
  else api.invoke('sync:watch', pair.id, on).catch(toastFailure)
}

export async function removePair(pair: SyncPairView): Promise<void> {
  const message = t('sync.confirm_delete', { local: pair.local, remote: pair.remote })
  if (await confirmChoice(t('qa.delete'), message, t('qa.delete'), t('btn.cancel')))
    await api.invoke('sync:remove', pair.id).catch(toastFailure)
}

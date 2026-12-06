// What the explorer does to files: create, rename, upload, download, open, archive, link, move and delete.
import type { FileEntry } from '@shared/files/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as archiveTools from '@shared/files/archive'
import * as fileTools from '@shared/files/file-tools'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog } from '../../ui/dialogs/form'
import { openMenu, type MenuEntry } from '../../ui/menu/menu'
import { hideToast, toast, toastError } from '../../ui/toast'
import { useSettings } from '../settings/settings-store'
import { explorerHooks } from './explorer-hooks'
import { transferFiles } from './file-clipboard'
import { baseName, joinPath } from './file-format'
import { fullPath, loadPane, refreshFolders, runOnPane, type Pane } from './pane'

interface NameQuestion {
  title: string
  label: string
  ok: string
  value?: string
  /** only the name before its extension is selected */
  selectEnd?: number
}

async function askName({ title, label, ok, value = '', selectEnd }: NameQuestion): Promise<string> {
  const values = await formDialog(title, [{ name: 'name', label, value, selectEnd }], ok)
  return String(values?.name ?? '').trim()
}

export async function newItem(pane: Pane, kind: 'dir' | 'file'): Promise<void> {
  const title = t(kind === 'dir' ? 'tb.new_folder' : 'tb.new_file')
  const name = await askName({ title, label: t('dlg.name'), ok: t('btn.create') })
  if (!name) return
  const channel = kind === 'dir' ? 'sftp:mkdir' : 'sftp:touch'
  await runOnPane(pane, id => api.invoke(channel, id, joinPath(pane.path, name)))
}

/** the name is selected without its extension, as in the Finder */
export async function renameItem(pane: Pane, entry: FileEntry): Promise<void> {
  const dot = entry.isDir ? -1 : entry.name.lastIndexOf('.')
  const name = await askName({
    title: t('ctx.rename'),
    label: t('dlg.new_name'),
    ok: t('btn.rename'),
    value: entry.name,
    selectEnd: dot > 0 ? dot : undefined,
  })
  if (!name || name === entry.name) return
  await runOnPane(pane, id => api.invoke('sftp:rename', id, fullPath(pane, entry), joinPath(pane.path, name)))
}

export async function upload(pane: Pane, paths: string[], dir = pane.path): Promise<void> {
  await runOnPane(
    pane,
    async id => {
      if (!(await api.invoke('sftp:upload', id, paths, dir))) return
      toast(t('t.uploaded'))
      refreshFolders([dir])
    },
    false,
  )
}

/** on macOS one dialog picks files and folders; elsewhere the dialog does one or the other */
export async function uploadPicker(pane: Pane, x: number, y: number): Promise<void> {
  const pick = async (kind: 'any' | 'file' | 'dir') => {
    const paths = await api.invoke('files:pick', kind)
    if (paths.length && pane.path) await upload(pane, paths)
  }
  if (api.platform === 'darwin') return pick('any')
  openMenu(x, y, [
    { label: t('up.files'), icon: 'file', run: () => void pick('file') },
    { label: t('up.folder'), icon: 'folder', run: () => void pick('dir') },
  ])
}

const SHOW_IN_FOLDER: Record<string, string> = { darwin: 'dl.show_mac', win32: 'dl.show_win' }

/** "Show in Finder", "Show in Explorer"… */
export const revealLabel = (): string => t(SHOW_IN_FOLDER[api.platform] ?? 'dl.show_other')

export const revealFile = (path: string): Promise<void> => api.invoke('files:reveal', path).catch(toastError)

/** "Downloaded to …" with a button that shows the file in the Finder / Explorer */
export function downloadedToast(path: string): void {
  toast(t('t.downloaded', { path }), false, 8000, { label: revealLabel(), run: () => void revealFile(path) })
}

export async function download(pane: Pane, entries: FileEntry[], hold = false): Promise<void> {
  const paths = entries.map(entry => fullPath(pane, entry))
  await runOnPane(
    pane,
    async id => {
      const saved = await api.invoke('sftp:download', id, paths, hold ? { hold: true } : undefined)
      if (saved) downloadedToast(saved)
    },
    false,
  )
}

/** in its application (or the one given) */
export const editWith = (pane: Pane, path: string, app?: string): Promise<void> =>
  runOnPane(pane, id => api.invoke('sftp:edit', id, path, app), false)

/** in the editor chosen in Settings (Cyberdog's own by default) */
export function openFile(pane: Pane, path: string): Promise<void> | void {
  const editor = useSettings().settings.defaultEditor
  if ((!editor || editor === 'internal') && explorerHooks.openInEditor) return explorerHooks.openInEditor(pane, path)
  return editWith(pane, path, editor && !['system', 'internal'].includes(editor) ? editor : undefined)
}

/** a folder opens in the pane, a file in its editor */
export function openEntry(pane: Pane, entry: FileEntry): Promise<void> | void {
  const path = fullPath(pane, entry)
  return entry.isDir ? loadPane(pane, path, { known: true }) : openFile(pane, path)
}

/** the "Edit with" submenu */
export async function editWithItems(pane: Pane, path: string): Promise<MenuEntry[]> {
  const apps = await api.invoke('apps:list')
  const other = async () => {
    const app = await api.invoke('apps:pick')
    if (app) await editWith(pane, path, app)
  }
  const internal: MenuEntry[] = explorerHooks.openInEditor
    ? [{ label: t('editor.internal'), icon: 'file-code', run: () => explorerHooks.openInEditor?.(pane, path) }, '-']
    : []
  return [
    ...internal,
    ...apps.map(app => ({ label: app.label, run: () => void editWith(pane, path, app.target) })),
    { label: t('ctx.default_app'), run: () => void editWith(pane, path) },
    '-',
    { label: t('ctx.other'), run: () => void other() },
  ]
}

/** a long operation: a message stays while it runs */
async function withProgress(pane: Pane, busy: string, done: string, operation: (id: string) => Promise<unknown>) {
  toast(busy, false, 600000)
  await runOnPane(pane, async id => {
    await operation(id)
    toast(done)
  })
  hideToast()
}

export async function extractArchive(pane: Pane, file: FileEntry, toFolder: boolean): Promise<void> {
  const name = file.name
  if (
    !toFolder &&
    !(await confirmChoice(
      t('ctx.extract_here'),
      t('dlg.confirm_extract', { name }),
      t('ctx.extract_here'),
      t('btn.cancel'),
    ))
  )
    return
  await withProgress(pane, t('t.extracting', { name }), t('t.extracted', { name }), id =>
    api.invoke('sftp:extract', id, fullPath(pane, file), toFolder),
  )
}

export async function compressItems(pane: Pane, entries: FileEntry[], format: string): Promise<void> {
  const names = entries.map(entry => entry.name)
  const out = await askName({
    title: t('ctx.compress'),
    label: t('dlg.archive_name'),
    ok: t('btn.create'),
    value: archiveTools.archiveName(names, format),
  })
  if (!out) return
  await withProgress(pane, t('t.compressing', { name: out }), t('t.compressed', { name: out }), id =>
    api.invoke('sftp:compress', id, pane.path, names, format, out),
  )
}

export async function newSymlink(pane: Pane, target = ''): Promise<void> {
  const values = await formDialog(
    t('ctx.symlink'),
    [
      { name: 'name', label: t('link.name'), value: target ? baseName(target) + ' (link)' : '' },
      { name: 'target', label: t('link.target'), value: target },
    ],
    t('btn.create'),
  )
  const name = String(values?.name ?? '').trim()
  const to = String(values?.target ?? '').trim()
  if (!name || !to) return
  await runOnPane(pane, id =>
    api.invoke('files:symlink', id, to, name.startsWith('/') ? name : joinPath(pane.path, name)),
  )
}

export async function shareLink(pane: Pane, path: string): Promise<void> {
  const values = await formDialog(
    t('ctx.share_link'),
    [
      {
        name: 'ttl',
        label: t('share.expiry'),
        type: 'select',
        value: '86400',
        options: [
          ['3600', t('share.1h')],
          ['86400', t('share.1d')],
          ['604800', t('share.7d')],
        ],
      },
    ],
    t('btn.copy'),
  )
  if (!values) return
  await runOnPane(
    pane,
    async id => {
      await navigator.clipboard.writeText(await api.invoke('storage:link', id, path, Number(values.ttl)))
      toast(t('t.link_copied'))
    },
    false,
  )
}

export const canCopyUrl = (pane: Pane): boolean => !!fileTools.fileUrl(pane.server, '/')

export function copyText(text: string, message?: string): void {
  void navigator.clipboard.writeText(text)
  if (message) toast(message)
}

export function copyUrls(pane: Pane, paths: string[]): void {
  const urls = paths.map(path => fileTools.fileUrl(pane.server, path)).filter(Boolean)
  if (urls.length) copyText(urls.join('\n'), t('t.url_copied'))
}

export async function moveTo(pane: Pane, entries: FileEntry[]): Promise<void> {
  const id = pane.connection.id
  if (!entries.length || !id) return
  const values = await formDialog(
    t('ctx.move_to'),
    [{ name: 'dir', label: t('move.dir'), value: pane.path }],
    t('btn.move'),
  )
  const typed = String(values?.dir ?? '')
    .trim()
    .replace(/(.)\/+$/, '$1')
  if (!typed) return
  const dir = typed.startsWith('/') ? typed : joinPath(pane.path, typed)
  if (dir !== pane.path)
    await transferFiles(pane, { connId: id, paths: entries.map(entry => fullPath(pane, entry)) }, dir, 'move')
}

export async function deleteFiles(pane: Pane, entries: FileEntry[]): Promise<void> {
  const [first] = entries
  if (!first) return
  const message =
    entries.length === 1
      ? t('dlg.confirm_del_one', { name: first.name })
      : t('dlg.confirm_del_many', { n: entries.length })
  if (!(await confirmChoice(t('ctx.delete'), message, t('ctx.delete'), t('btn.cancel')))) return
  await runOnPane(pane, id =>
    api.invoke(
      'sftp:rm',
      id,
      entries.map(entry => fullPath(pane, entry)),
    ),
  )
}

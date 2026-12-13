// The context menus of the explorer: a file or a selection, the empty space of the list, a folder of the path.
import type { FileEntry } from '@shared/files/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import * as archiveTools from '@shared/files/archive'
import * as fileTools from '@shared/files/file-tools'
import * as shortcuts from '../shortcuts/bindings'
import { formDialog } from '../../ui/dialogs/form'
import { tidy, type MenuEntry } from '../../ui/menu/menu'
import { toastError } from '../../ui/toast'
import { canLink, hasPermissions, isShell, serverTarget } from '../servers/server-labels'
import { useServers } from '../servers/servers-store'
import { explorerHooks } from './explorer-hooks'
import { copyFiles, duplicateFiles, fileClipboard, folderLabel, pasteFiles } from './file-clipboard'
import * as files from './file-operations'
import { openFileInfo } from './file-info'
import { openPermissions } from './permissions'
import { fullPath, refreshPane, selectedEntries, type Pane } from './pane'

/** the label of a shortcut on this computer: ⌘C on macOS, Ctrl+C elsewhere */
export const keyHint = (combo: string): string => shortcuts.label(combo, api.platform === 'darwin')

/** the servers files can be copied to (connection to connection) */
const copyTargets = () => useServers().servers.filter(server => !server.loading && !server.vaultId)

async function copyToServer(pane: Pane, paths: string[]): Promise<void> {
  const choices = copyTargets()
  const preferred = choices.find(server => server.id !== pane.server.id) ?? choices[0]
  if (!preferred) return
  const values = await formDialog(
    t('ctx.copy_to_server'),
    [
      {
        name: 'server',
        label: t('copy.server'),
        type: 'select',
        value: preferred.id,
        options: choices.map(server => [server.id, `${server.name} — ${serverTarget(server)}`] as const),
      },
      { name: 'dir', label: t('copy.dir'), value: '/' },
    ],
    t('btn.copy'),
  )
  const id = pane.connection.id
  if (!values || !id) return
  const dir = String(values.dir).trim() || '/'
  await api.invoke('transfer:copyToServer', id, paths, String(values.server), dir).catch(toastError)
}

const pasteItem = (pane: Pane, dir = pane.path): MenuEntry[] =>
  fileClipboard.value && dir
    ? [{ label: t('ctx.paste'), icon: 'clipboard', hint: keyHint('Mod+V'), run: () => void pasteFiles(pane, dir) }]
    : []

/** the items of the folder shown (the empty space of the list, and the end of a file's menu) */
export function folderItems(pane: Pane, x: number, y: number): MenuEntry[] {
  return [
    { label: t('tb.new_folder'), icon: 'folder-plus', run: () => void files.newItem(pane, 'dir') },
    { label: t('tb.new_file'), icon: 'file-plus', run: () => void files.newItem(pane, 'file') },
    ...(isShell(pane.server)
      ? [{ label: t('ctx.symlink'), icon: 'link', run: () => void files.newSymlink(pane) }]
      : []),
    ...pasteItem(pane),
    { label: t('tb.upload'), icon: 'upload', run: () => void files.uploadPicker(pane, x, y) },
    ...(!pane.local
      ? [{ label: t('ctx.new_tab'), icon: 'plus', run: () => explorerHooks.openTab(pane.server, pane.path) }]
      : []),
    ...explorerHooks.syncItems(pane, pane.path),
    ...explorerHooks.systemItems(pane, pane.path),
    { label: t('tb.refresh'), icon: 'refresh', run: () => void refreshPane(pane) },
  ]
}

function transferItems(pane: Pane, selection: FileEntry[]): MenuEntry[] {
  if (pane.server.type === 'local') return []
  const paths = selection.map(entry => fullPath(pane, entry))
  return [
    { label: t('ctx.download'), icon: 'download', run: () => void files.download(pane, selection) },
    { label: t('ctx.queue'), icon: 'download', run: () => void files.download(pane, selection, true) },
    ...(copyTargets().length
      ? [{ label: t('ctx.copy_to_server'), icon: 'upload', run: () => void copyToServer(pane, paths) }]
      : []),
  ]
}

function clipboardItems(pane: Pane, selection: FileEntry[], one: FileEntry | null): MenuEntry[] {
  const pasteInto: MenuEntry[] = one?.isDir
    ? [
        {
          label: t('ctx.paste_into', { name: one.name }),
          icon: 'clipboard',
          run: () => void pasteFiles(pane, fullPath(pane, one)),
        },
      ]
    : pasteItem(pane)
  return [
    { label: t('ctx.copy'), icon: 'copy', hint: keyHint('Mod+C'), run: () => copyFiles(pane) },
    { label: t('ctx.cut'), icon: 'scissors', hint: keyHint('Mod+X'), run: () => copyFiles(pane, true) },
    ...(fileClipboard.value ? pasteInto : []),
    {
      label: t('ctx.duplicate'),
      icon: 'copy',
      hint: keyHint('Mod+D'),
      run: () =>
        duplicateFiles(
          pane,
          selection.map(e => e.name),
        ),
    },
    { label: t('ctx.move_to'), icon: 'folder', run: () => void files.moveTo(pane, selection) },
    ...(one
      ? [{ label: t('ctx.rename'), icon: 'pencil', hint: 'F2', run: () => void files.renameItem(pane, one) }]
      : []),
  ]
}

function copyTextItem(pane: Pane, selection: FileEntry[]): MenuEntry {
  const paths = selection.map(entry => fullPath(pane, entry))
  return {
    label: t('ctx.copy_text'),
    icon: 'copy',
    children: () => [
      { label: t('ctx.copy_name'), run: () => files.copyText(selection.map(entry => entry.name).join('\n')) },
      { label: t('ctx.copy_path'), hint: keyHint('Mod+Shift+C'), run: () => files.copyText(paths.join('\n')) },
      ...(files.canCopyUrl(pane) ? [{ label: t('ctx.copy_url'), run: () => files.copyUrls(pane, paths) }] : []),
    ],
  }
}

function archiveItems(pane: Pane, selection: FileEntry[], one: FileEntry | null): MenuEntry[] {
  if (!isShell(pane.server)) return []
  const kind = one && !one.isDir ? archiveTools.kind(one.name) : null
  const extract: MenuEntry[] =
    one && kind
      ? [
          { label: t('ctx.extract_here'), icon: 'archive', run: () => void files.extractArchive(pane, one, false) },
          ...(kind.single
            ? []
            : [
                {
                  label: t('ctx.extract_to', { name: archiveTools.folderName(one.name) }),
                  icon: 'folder-plus',
                  run: () => void files.extractArchive(pane, one, true),
                },
              ]),
        ]
      : []
  const compress: MenuEntry = {
    label: t('ctx.compress'),
    icon: 'archive',
    children: () =>
      archiveTools.formats.map(format => ({
        label: '.' + format,
        run: () => void files.compressItems(pane, selection, format),
      })),
  }
  return [...extract, compress]
}

function oneFileItems(pane: Pane, one: FileEntry): MenuEntry[] {
  const path = fullPath(pane, one)
  const server = pane.server
  const items: Array<MenuEntry | false> = [
    hasPermissions(server) && {
      label: t('ctx.permissions'),
      icon: 'lock',
      run: () => openPermissions(pane, one, path),
    },
    !one.isDir &&
      canLink(server) && { label: t('ctx.share_link'), icon: 'link', run: () => void files.shareLink(pane, path) },
    isShell(server) && { label: t('ctx.symlink_to'), icon: 'link', run: () => void files.newSymlink(pane, path) },
    one.isDir &&
      !pane.local && { label: t('ctx.open_tab'), icon: 'plus', run: () => explorerHooks.openTab(server, path) },
  ]
  return [
    ...items.filter(item => item !== false),
    ...(one.isDir ? explorerHooks.syncItems(pane, path, { panes: false }) : []),
    ...(one.isDir ? explorerHooks.systemItems(pane, path) : []),
  ]
}

/** the menu of the selection (the row right-clicked is selected first) */
export function selectionMenu(pane: Pane, x: number, y: number): MenuEntry[] {
  const selection = selectedEntries(pane)
  const one = selection.length === 1 ? (selection[0] ?? null) : null
  const editWith: MenuEntry[] =
    one && !one.isDir
      ? [{ label: t('ctx.edit_with'), icon: 'edit', children: () => files.editWithItems(pane, fullPath(pane, one)) }]
      : []
  return tidy([
    ...transferItems(pane, selection),
    '-',
    ...clipboardItems(pane, selection, one),
    copyTextItem(pane, selection),
    '-',
    ...editWith,
    ...explorerHooks.compareItems(pane, selection),
    ...archiveItems(pane, selection, one),
    ...(one ? oneFileItems(pane, one) : []),
    { label: t('ctx.info'), icon: 'info', hint: keyHint('Mod+I'), run: () => openFileInfo(pane, selection) },
    '-',
    { label: t('ctx.delete'), icon: 'trash', danger: true, run: () => void files.deleteFiles(pane, selection) },
    '-',
    ...folderItems(pane, x, y),
  ])
}

/** a folder of the path: copy it, paste into it, open it in a tab, type a path */
export function crumbMenu(pane: Pane, dir: string, editPath: () => void): MenuEntry[] {
  const url = fileTools.fileUrl(pane.server, dir)
  return tidy([
    { label: t('ctx.copy_path'), icon: 'copy', run: () => files.copyText(dir) },
    ...(url ? [{ label: t('ctx.copy_url'), icon: 'link', run: () => files.copyText(url, t('t.url_copied')) }] : []),
    ...(fileClipboard.value
      ? [
          {
            label: t('ctx.paste_into', { name: folderLabel(dir) }),
            icon: 'clipboard',
            run: () => void pasteFiles(pane, dir),
          },
        ]
      : []),
    ...(!pane.local
      ? [{ label: t('ctx.open_tab'), icon: 'plus', run: () => explorerHooks.openTab(pane.server, dir) }]
      : []),
    '-',
    { label: t('kb.path'), icon: 'pencil', hint: keyHint('Mod+L'), run: editPath },
  ])
}

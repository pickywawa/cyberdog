// Exporting and importing the configuration as a ZIP, and importing servers from other clients (FileZilla, WinSCP,
// Cyberduck…, see import/import-main.ts).
import crypto from 'node:crypto'
import path from 'node:path'
import { dialog, ipcMain } from 'electron'
import type { ServerDraft } from '@shared/servers/types'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import * as importMain from '../import/import-main'
import { ServerEditor } from '../servers/server-editor'
import * as configTransfer from './config-transfer'

type Data = ReturnType<typeof configTransfer.portable>

/** The configuration as the export and the merge see it. */
function configData(ctx: AppContext) {
  const { groups, servers, actions, savedPaths } = ctx.config
  return { groups, servers, actions, paths: savedPaths }
}

/** What the export dialog lists: the servers of secret vaults stay out. */
function catalog(ctx: AppContext) {
  const { groups, actions, savedPaths } = ctx.config
  return { groups, servers: ctx.servers.list().filter(s => !s.vaultId), actions, paths: savedPaths }
}

async function exportConfiguration(ctx: AppContext, selection: unknown) {
  const { app, config, extension, t, window } = ctx
  config.assertPathsReadable()
  // portable server references come before filtering: a path can target an existing server on import
  let data = configTransfer.select(
    configTransfer.portable(configData(ctx)),
    // select() checks the selection
    configTransfer.withServerItems(configData(ctx), selection as configTransfer.Selection),
  ) as Data
  if (extension.prepareExport) data = extension.prepareExport(data) as Data
  const lists = data as Record<string, unknown[] | undefined>
  const count = configTransfer.TYPES.reduce((n: number, key: string) => n + (lists[key]?.length ?? 0), 0)
  if (!count) throw new Error(t('config.empty'))
  const r = await window.showSaveDialog({
    defaultPath: path.join(app.getPath('downloads'), 'cyberdog-config.zip'),
    filters: [{ name: 'Zip', extensions: ['zip'] }],
  })
  if (r.canceled || !r.filePath) return null
  configTransfer.writeBundle(data, r.filePath, extension.bundleOptions?.(data) as object | undefined)
  return { path: r.filePath, count }
}

async function importConfiguration(ctx: AppContext) {
  const { config, extension, settings, t, window } = ctx
  const r = await window.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Cyberdog configuration ZIP', extensions: ['zip'] }],
  })
  const file = r.filePaths[0]
  if (r.canceled || !file) return null
  const bundle = configTransfer.readBundle(file, extension.readBundleOptions?.() as object | undefined)
  settings.checkConfigRoot(t('config.unavailable'))
  config.assertPathsReadable()
  const result = configTransfer.merge(configData(ctx), bundle, extension.finalizeImport as configTransfer.Finalize)
  // the merge checked every item it added
  const { groups, servers, actions, paths } = result.data as unknown as ReturnType<typeof configData>
  config.replaceAll({ groups, servers, actions, savedPaths: paths })
  return { ...catalog(ctx), added: result.added, skipped: result.skipped }
}

function registerClientImport(ctx: AppContext): void {
  const { config, servers, window } = ctx
  const editor = new ServerEditor(ctx)
  importMain.register({
    ipcMain,
    dialog,
    getWin: () => window.current,
    servers: () => config.servers,
    groups: () => config.groups,
    groupByName: (name: string) => config.groupByName(name),
    addGroup: (name: string) => {
      const group = { id: crypto.randomUUID(), name }
      config.groups.push(group)
      config.persistGroups()
      return group
    },
    saveServer: draft => editor.save(draft as ServerDraft),
    list: () => servers.list(),
  })
}

export function registerConfigTransfer(ctx: AppContext): void {
  handle('config:catalog', () => {
    ctx.settings.checkConfigRoot(ctx.t('config.unavailable'))
    ctx.config.assertPathsReadable()
    return catalog(ctx)
  })
  handle('config:export', selection => exportConfiguration(ctx, selection))
  handle('config:import', () => importConfiguration(ctx))
  registerClientImport(ctx)
}

// Quick actions: bash scripts saved next to the servers and run on a connection.
import crypto from 'node:crypto'
import path from 'node:path'
import type { AssetDraft, QuickAction } from '@shared/servers/types'
import * as actionCommands from '../../../shared/actions/action-commands'
import type { AppContext, Feature } from '../../core/app-context'
import { handle } from '../../core/ipc'
import { exec, quote } from '../../core/shell'
import * as share from '../config-transfer/share'

/** The script travels base64-encoded on the command line, which caps its size. */
const MAX_SCRIPT = 60000
const RUN_TIMEOUT = 120000

export const allActions = (ctx: AppContext): QuickAction[] => [...ctx.config.actions, ...ctx.extension.actions()]

function saveAction(ctx: AppContext, draft: AssetDraft & { script?: string; serverId?: string }): void {
  const { config, t } = ctx
  const name = draft.name?.trim()
  if (!name || !draft.script?.trim()) throw new Error(t('err.name_script_required'))
  if (draft.script.length > MAX_SCRIPT) throw new Error(t('err.script_too_big'))
  // an action can be made for one server only (local actions: the shared spaces do not carry it)
  const serverId = typeof draft.serverId === 'string' && draft.serverId ? draft.serverId : null
  if (serverId && !config.servers.some(s => s.id === serverId)) throw new Error(t('err.server_not_found'))
  let action = config.actions.find(a => a.id === draft.id)
  if (!action) {
    action = { id: crypto.randomUUID(), name, script: draft.script }
    config.actions.push(action)
  }
  Object.assign(action, { name, script: draft.script })
  if (serverId) action.serverId = serverId
  else delete action.serverId
  config.persistActions()
}

const isImportable = (item: unknown): item is { name: string; script: string } => {
  const b = item as { name?: unknown; script?: unknown } | null
  return (
    typeof b?.name === 'string' &&
    typeof b.script === 'string' &&
    !!b.name.trim() &&
    !!b.script.trim() &&
    b.script.length <= MAX_SCRIPT
  )
}

async function importZip(ctx: AppContext): Promise<{ actions: QuickAction[]; added: number } | null> {
  const { config, window } = ctx
  const r = await window.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Zip', extensions: ['zip'] }],
  })
  const file = r.filePaths[0]
  if (r.canceled || !file) return null
  let added = 0
  for (const item of (await share.readZip(file)) as unknown[]) {
    if (!isImportable(item)) continue
    if (config.actions.some(a => a.name === item.name && a.script === item.script)) continue
    config.actions.push({ id: crypto.randomUUID(), name: item.name.trim(), script: item.script })
    added++
  }
  config.persistActions()
  return { actions: allActions(ctx), added }
}

function registerCatalog(ctx: AppContext): void {
  const { app, config, extension, t, window } = ctx
  handle('actions:list', () => allActions(ctx))
  handle('actions:save', async draft => {
    if (draft?.teamId && draft.serverId) throw new Error(t('qa.server_local_only'))
    if (await extension.routeAsset('actions', draft)) return allActions(ctx)
    saveAction(ctx, draft)
    await extension.finishAssetMove(draft)
    return allActions(ctx)
  })
  handle('actions:delete', async id => {
    if (await extension.deleteAsset('actions', id)) return allActions(ctx)
    config.actions = config.actions.filter(a => a.id !== id)
    config.persistActions()
    return allActions(ctx)
  })
  handle('actions:exportZip', async () => {
    if (!config.actions.length) throw new Error(t('err.no_actions_export'))
    const r = await window.showSaveDialog({
      defaultPath: path.join(app.getPath('downloads'), 'cyberdog-actions.zip'),
      filters: [{ name: 'Zip', extensions: ['zip'] }],
    })
    if (r.canceled || !r.filePath) return null
    await share.exportZip(config.actions, r.filePath, ['name', 'script'])
    return { path: r.filePath, count: config.actions.length }
  })
  handle('actions:importZip', () => importZip(ctx))
}

export const registerActions: Feature = ctx => {
  registerCatalog(ctx)
  // vars: the answers to a form the action asked for (cyberdog:select / input / buttons), set before the script runs;
  // the script is decoded on the server so that stdin stays free for interactive scripts
  handle('action:run', async (connId, script, vars) => {
    const connection = ctx.connections.shell(connId)
    let text = script
    if (text && typeof text === 'object') text = await ctx.extension.resolveAction(text, connection.server)
    if (typeof text !== 'string' || text.length > MAX_SCRIPT) throw new Error('invalid_script')
    const full = actionCommands.exports(vars) + text
    const started = Date.now()
    const encoded = Buffer.from(full).toString('base64')
    const r = await exec(connection.client, `bash -c "$(printf %s ${quote(encoded)} | base64 -d)"`, {
      timeout: RUN_TIMEOUT,
    })
    return { code: r.code, out: r.out, ms: Date.now() - started }
  })
}

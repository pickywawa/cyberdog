// Updates (updater.js) and the "What's new" tab (src/shared/changelog.json, built from the README release notes).
import fs from 'node:fs'
import path from 'node:path'
import { dialog, ipcMain, net, shell } from 'electron'
import type { ChangelogEntry } from '@shared/settings/types'
import changelogFile from '../../../shared/changelog.json'
import type { AppContext } from '../../core/app-context'
import { handle } from '../../core/ipc'
import createUpdater from './updater'
import whatsNew from './whats-new'

export interface Updater {
  setAutoDownload(value: boolean): void
  check(): unknown
}

export interface UpdatesFeature {
  updater: Updater
  /** at launch, once the settings are read: the "What's new" tab opens on the first launch of a version */
  recordLaunch(): void
}

const changelog = changelogFile as unknown as ChangelogEntry[]

/** Records the version launched; the tab opens on the first launch of a new version. */
function recordVersionLaunch(ctx: AppContext): boolean {
  const { app, settings } = ctx
  // before this version, nothing recorded the version: a saved settings or window state means an update
  const userData = app.getPath('userData')
  const existingUser = ['settings.json', 'window-state.json'].some(f => fs.existsSync(path.join(userData, f)))
  const { show, patch } = whatsNew.versionLaunch({
    lastVersion: settings.current.lastVersion,
    current: app.getVersion(),
    existingUser,
  })
  if (!patch) return false
  settings.assign(patch)
  try {
    settings.save()
  } catch (error) {
    console.error('Unable to save the version launch:', error)
  }
  return show && changelog.length > 0
}

export function registerUpdates(ctx: AppContext): UpdatesFeature {
  const { app, settings, t, window } = ctx
  let showWhatsNew = false
  // show: open the tab now (first launch of this version; answered once)
  handle('app:changelog', () => {
    const show = showWhatsNew
    showWhatsNew = false
    return {
      entries: changelog,
      current: app.getVersion(),
      installedOn: settings.current.installedOn || '',
      today: whatsNew.localDate(),
      show,
    }
  })
  const updater = createUpdater({
    app,
    ipcMain,
    net,
    shell,
    dialog,
    send: window.sendUntyped,
    t,
    getWindow: () => window.current,
    getSettings: () => settings.current,
  }) as Updater
  return {
    updater,
    recordLaunch() {
      showWhatsNew = recordVersionLaunch(ctx)
    },
  }
}

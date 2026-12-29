// The settings being edited in the dialog, saved together with its Save button.
import { DEFAULT_SETTINGS, type Settings, type SettingsPatch } from '@shared/settings/types'

export type SettingsDraft = Pick<
  Settings,
  | 'lang'
  | 'theme'
  | 'configPath'
  | 'defaultEditor'
  | 'editorWrap'
  | 'editorMinimap'
  | 'editorFontSize'
  | 'autoDownload'
  | 'restoreConnections'
  | 'showLocalPane'
  | 'maxTransfers'
  | 'autoTerminal'
  | 'startAction'
  | 'termAction'
  | 'termScrollback'
  | 'termRightClickPaste'
  | 'termLog'
  | 'termLogDir'
  | 'notifyLongTasks'
>

export const draftOf = (settings: Settings): SettingsDraft => ({
  lang: settings.lang,
  theme: settings.theme || 'dracula',
  configPath: settings.configPath || '',
  defaultEditor: settings.defaultEditor || 'internal',
  editorWrap: !!settings.editorWrap,
  editorMinimap: settings.editorMinimap !== false,
  editorFontSize: settings.editorFontSize || 13,
  autoDownload: !!settings.autoDownload,
  restoreConnections: !!settings.restoreConnections,
  showLocalPane: !!settings.showLocalPane,
  maxTransfers: settings.maxTransfers || 2,
  autoTerminal: !!settings.autoTerminal,
  startAction: settings.startAction || '',
  termAction: settings.termAction || '',
  termScrollback: settings.termScrollback || DEFAULT_SETTINGS.termScrollback,
  termRightClickPaste: !!settings.termRightClickPaste,
  termLog: !!settings.termLog,
  termLogDir: settings.termLogDir || '',
  notifyLongTasks: settings.notifyLongTasks !== false,
})

export const patchOf = (draft: SettingsDraft): SettingsPatch => ({
  ...draft,
  configPath: draft.configPath.trim(),
  termLogDir: draft.termLogDir.trim(),
})

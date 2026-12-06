// The pure modules of src/shared/ shared with the main process, typed for the interface.
import i18nModule from '@shared/i18n/i18n.js'
import workspaceI18nModule from '@shared/i18n/workspace-i18n.js'

export interface I18nCatalog {
  LANGS: Record<string, string>
  RTL: Set<string>
  D: Record<string, Record<string, string>>
  t(lang: string, key: string, vars?: Record<string, unknown>): string
}

export const i18nCatalog = i18nModule as unknown as I18nCatalog

// the texts of the account, teams, vaults and bastions are added to the catalog once
;(workspaceI18nModule as unknown as { apply(d: I18nCatalog['D']): void }).apply(i18nCatalog.D)

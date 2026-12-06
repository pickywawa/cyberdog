// Translated texts of the main process (dialogs, menus, error messages), in the language of the settings.
import i18n from '../../shared/i18n/i18n'

export type Translate = (key: string, vars?: Record<string, unknown>) => string

interface I18nModule {
  t(lang: string, key: string, vars?: Record<string, unknown>): string
  LANGS: Record<string, string>
}

const catalog = i18n as unknown as I18nModule

export const LANGS = catalog.LANGS

export const isLanguage = (lang: unknown): lang is string => typeof lang === 'string' && lang in catalog.LANGS

export const translator =
  (lang: () => string): Translate =>
  (key, vars) =>
    catalog.t(lang(), key, vars)

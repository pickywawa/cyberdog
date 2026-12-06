// Translated texts of the main process (dialogs, menus, error messages), in the language of the settings.
import { LANGS, t } from '../../shared/i18n/i18n'

export type Translate = (key: string, vars?: Record<string, unknown>) => string

export { LANGS }

export const isLanguage = (lang: unknown): lang is string => typeof lang === 'string' && lang in LANGS

export const translator =
  (lang: () => string): Translate =>
  (key, vars) =>
    t(lang(), key, vars)

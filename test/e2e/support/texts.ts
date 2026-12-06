// The interface texts, read from the application's own translations so the scenarios follow wording changes.
import { t } from '../../../src/shared/i18n/i18n'

export const text = (key: string, lang = 'en', vars?: Record<string, unknown>) => t(lang, key, vars)

// The interface texts, read from the application's own translations so the scenarios follow wording changes.
import path from 'node:path'

const root = path.resolve(__dirname, '../../..')

type Translate = (lang: string, key: string, vars?: Record<string, unknown>) => string

function loadTranslate(): Translate {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const i18n = require(path.join(root, 'src/shared/i18n/i18n.js')) as { t: Translate }
  return i18n.t
}

const translate = loadTranslate()

export const text = (key: string, lang = 'en', vars?: Record<string, unknown>) => translate(lang, key, vars)

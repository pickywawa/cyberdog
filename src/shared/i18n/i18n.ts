// The translations, shared by the main process and the interface: one JSON catalog per language in locales/.
// English, French, German and Italian are complete; the other languages are packs that fall back to English.
// Plurals: `key_one` when n is 1, otherwise `key`; packs may also hold `key_two`, `key_few`, `key_many` or `key_zero`
// (the categories of Intl.PluralRules).
import ar from './locales/ar.json'
import de from './locales/de.json'
import en from './locales/en.json'
import es from './locales/es.json'
import fr from './locales/fr.json'
import hi from './locales/hi.json'
import id from './locales/id.json'
import it from './locales/it.json'
import ja from './locales/ja.json'
import ko from './locales/ko.json'
import pt from './locales/pt.json'
import ru from './locales/ru.json'
import tr from './locales/tr.json'
import zh from './locales/zh.json'

export type Catalog = Readonly<Record<string, string>>
export type Vars = Record<string, unknown>

/** the languages of the settings, by code, in their own name */
export const LANGS: Readonly<Record<string, string>> = {
  ...{ en: 'English', fr: 'Français', de: 'Deutsch', it: 'Italiano', es: 'Español', pt: 'Português' },
  ...{ zh: '中文（简体）', ar: 'العربية', hi: 'हिन्दी', ru: 'Русский', ja: '日本語', ko: '한국어' },
  ...{ tr: 'Türkçe', id: 'Bahasa Indonesia' },
}

/** the languages written from right to left */
export const RTL: ReadonlySet<string> = new Set(['ar'])

/** the languages whose catalog is a pack: incomplete, with the plural forms of Intl.PluralRules */
export const PACK_CODES: readonly string[] = ['es', 'pt', 'zh', 'ar', 'hi', 'ru', 'ja', 'ko', 'tr', 'id']

export const CATALOGS: Readonly<Record<string, Catalog>> = {
  ...{ en, fr, de, it, es, pt, zh },
  ...{ ar, hi, ru, ja, ko, tr, id },
}

const english: Catalog = en
const rules = new Map<string, Intl.PluralRules>()

function pluralRules(lang: string): Intl.PluralRules {
  let found = rules.get(lang)
  if (!found) rules.set(lang, (found = new Intl.PluralRules(lang)))
  return found
}

/** the key of the plural form of n the catalog holds, or the key itself */
export function pluralKey(lang: string, key: string, n: number, catalog: Catalog): string {
  if (!PACK_CODES.includes(lang)) return n === 1 && `${key}_one` in catalog ? `${key}_one` : key
  const category = pluralRules(lang).select(n)
  return category !== 'other' && `${key}_${category}` in catalog ? `${key}_${category}` : key
}

/** the text of a key in a language (English when it has none, the key when English has none), with {name} filled in */
export function t(lang: string, key: string, vars?: Vars): string {
  const catalog = CATALOGS[lang] ?? english
  const found = typeof vars?.n === 'number' ? pluralKey(lang, key, vars.n, catalog) : key
  let text = catalog[found] ?? english[found] ?? key
  for (const [name, value] of Object.entries(vars ?? {})) text = text.split(`{${name}}`).join(String(value))
  return text
}

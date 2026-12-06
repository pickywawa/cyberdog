// Translations: the catalog of src/shared/i18n (also used by the main process), in the language of the settings.
// `t` reads the current language, so templates and computed values follow a change of language.
import { readonly, ref, type App } from 'vue'
import { i18nCatalog } from '../services/shared-modules'

export type Translate = (key: string, vars?: Record<string, unknown>) => string

const current = ref('en')

export const LANGS = i18nCatalog.LANGS

/** the language of the interface (dates and numbers follow it) */
export const language = (): string => current.value

export const t: Translate = (key, vars) => i18nCatalog.t(current.value, key, vars)

export function setLanguage(lang: string): void {
  current.value = lang in LANGS ? lang : 'en'
  document.documentElement.lang = current.value
  document.documentElement.dir = i18nCatalog.RTL.has(current.value) ? 'rtl' : 'ltr'
}

export function useI18n() {
  return { t, lang: readonly(current), setLanguage, LANGS }
}

/** $t in every template. */
export const i18nPlugin = {
  install(app: App): void {
    app.config.globalProperties.$t = t
  },
}

declare module 'vue' {
  interface ComponentCustomProperties {
    $t: Translate
  }
}

import { describe, it } from 'vitest'
import assert from 'node:assert'
import { CATALOGS, LANGS, PACK_CODES, t } from '../../../src/shared/i18n/i18n'

const en = CATALOGS.en!
const variables = (text: string): string => (text.match(/\{\w+\}/g) ?? []).sort().join()
/** the forms _one, _two and _zero may spell the number out (Arabic « عنصر واحد ») */
const sameVariables = (key: string, text: string, reference: string): boolean =>
  variables(text) === variables(reference) ||
  (/_(one|two|zero)$/.test(key) && variables(text.replace(/\{n\}/g, '')) === variables(reference.replace(/\{n\}/g, '')))
const PLURAL = /_(zero|two|few|many)$/

describe('translations', () => {
  it('every language of the settings has a catalog', () => {
    assert.deepStrictEqual(Object.keys(CATALOGS).sort(), Object.keys(LANGS).sort())
  })

  it('French, German and Italian hold the keys and variables of English', () => {
    for (const lang of ['fr', 'de', 'it']) {
      const catalog = CATALOGS[lang]!
      assert.deepStrictEqual(Object.keys(catalog).sort(), Object.keys(en).sort(), `${lang}: keys`)
      for (const key of Object.keys(en))
        assert.strictEqual(variables(catalog[key]!), variables(en[key]!), `${lang}:${key}`)
    }
  })

  it('packs hold every key of English, with its variables, and plural forms of known keys', () => {
    for (const code of PACK_CODES) {
      const pack = CATALOGS[code]!
      for (const key of Object.keys(en)) {
        assert.ok(pack[key]?.trim(), `${code}: missing ${key}`)
        assert.ok(sameVariables(key, pack[key]!, en[key]!), `${code}:${key}`)
      }
      for (const key of Object.keys(pack).filter(key => !(key in en))) {
        const base = key.replace(PLURAL, '')
        assert.ok(base !== key && base in en, `${code}: unknown key ${key}`)
        assert.ok(sameVariables(key, pack[key]!, en[base]!), `${code}:${key}`)
      }
    }
  })

  it('picks the plural form, falls back to English, fills the variables', () => {
    assert.strictEqual(t('fr', 'ex.items', { n: 1 }), '1 élément')
    assert.strictEqual(t('fr', 'ex.items', { n: 3 }), '3 éléments')
    assert.strictEqual(t('xx', 'btn.cancel'), 'Cancel')
    assert.strictEqual(t('es', 'ex.items', { n: 1 }), '1 elemento')
    assert.strictEqual(t('es', 'ex.items', { n: 4 }), '4 elementos')
    assert.strictEqual(t('en', 'cert.alert_count', { n: 1, server: 'web' }), 'web: 1 certificate alert.')
    assert.strictEqual(t('en', 'cert.alert_count', { n: 2, server: 'web' }), 'web: 2 certificate alerts.')
    assert.strictEqual(t('es', 'account.sign_out'), 'Cerrar sesión')
    assert.strictEqual(t('fr', 'account.email'), 'Adresse email')
    assert.strictEqual(t('en', 'no.such.key'), 'no.such.key')
  })
})

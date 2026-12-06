// The language of a file in the built-in editor, for its colours.

/** a language the editor knows: its id, the extensions and file names it colours */
export interface EditorLanguage {
  id: string
  extensions?: string[]
  filenames?: string[]
}

const NAMES: Record<string, string> = {
  '.env': 'ini',
  '.bashrc': 'shell',
  '.bash_profile': 'shell',
  '.profile': 'shell',
  '.zshrc': 'shell',
  '.zprofile': 'shell',
  crontab: 'shell',
  '.htaccess': 'ini',
  '.gitconfig': 'ini',
  '.editorconfig': 'ini',
  jenkinsfile: 'java',
}

const EXTS: Record<string, string> = {
  conf: 'ini',
  cnf: 'ini',
  cfg: 'ini',
  env: 'ini',
  properties: 'ini',
  service: 'ini',
  timer: 'ini',
  socket: 'ini',
  mount: 'ini',
  toml: 'ini',
  vue: 'html',
  svelte: 'html',
  log: 'plaintext',
  jsonl: 'json',
  zsh: 'shell',
  bash: 'shell',
}

/** the language with the longest extension the name ends with */
function byExtension(lower: string, languages: EditorLanguage[]): string | null {
  let best: string | null = null
  let length = 0
  for (const language of languages)
    for (const ext of language.extensions || []) {
      const e = ext.toLowerCase()
      if (lower.endsWith(e) && lower.length > e.length && e.length > length) [best, length] = [language.id, e.length]
    }
  return best
}

/** the language of a file for its colours: a few server files are added to what the editor knows */
export function languageFor(name: string, languages: EditorLanguage[] = []): string {
  const lower = String(name).toLowerCase()
  if (NAMES[lower]) return NAMES[lower]
  if (lower.startsWith('.env.')) return 'ini'
  const named = languages.find(language => (language.filenames || []).some(file => file.toLowerCase() === lower))
  if (named) return named.id
  const dot = lower.lastIndexOf('.')
  return byExtension(lower, languages) || (dot > 0 && EXTS[lower.slice(dot + 1)]) || 'plaintext'
}

// Monaco, the editor of VS Code: loaded the first time a file is opened, coloured by the app's theme.
import type { Settings } from '@shared/settings/types'
import type * as Monaco from 'monaco-editor'
import { shallowRef } from 'vue'

export type MonacoApi = typeof Monaco
export type TextModel = Monaco.editor.ITextModel
export type CodeEditor = Monaco.editor.IStandaloneCodeEditor
export type ViewState = Monaco.editor.ICodeEditorViewState

/** the languages it colours, [id, name] sorted by name (for the status bar) */
export const editorLanguages = shallowRef<Array<readonly [string, string]>>([])

let loading: Promise<MonacoApi> | null = null

const cssValue = (css: CSSStyleDeclaration, name: string): string => css.getPropertyValue(name).trim()

/** the editor's colours come from the CSS variables of the theme */
function themeColors(): Record<string, string> {
  const css = getComputedStyle(document.documentElement)
  const hex = (name: string): string | undefined => {
    const value = cssValue(css, name)
    return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined
  }
  const colors = {
    'editor.background': hex('--bg'),
    'editorGutter.background': hex('--bg'),
    'minimap.background': hex('--bg'),
    'editor.lineHighlightBackground': hex('--hover'),
    'editor.selectionBackground': hex('--sel'),
    'editorCursor.foreground': hex('--accent'),
    'editorLineNumber.activeForeground': hex('--text'),
    'editorLineNumber.foreground': hex('--dim'),
    'editorWidget.background': hex('--menu'),
    'editorSuggestWidget.background': hex('--menu'),
    focusBorder: hex('--accent'),
  }
  return Object.fromEntries(Object.entries(colors).filter((entry): entry is [string, string] => !!entry[1]))
}

function applyEditorTheme(monaco: MonacoApi): void {
  const light = cssValue(getComputedStyle(document.documentElement), 'color-scheme') === 'light'
  monaco.editor.defineTheme('cyberdog', {
    base: light ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [],
    colors: themeColors(),
  })
  monaco.editor.setTheme('cyberdog')
}

async function load(): Promise<MonacoApi> {
  const [monaco, { workerFor }] = await Promise.all([import('monaco-editor'), import('./monaco-workers')])
  self.MonacoEnvironment = { getWorker: (_id, label) => workerFor(label) }
  applyEditorTheme(monaco)
  // the theme of the app changes: the editor follows
  new MutationObserver(() => applyEditorTheme(monaco)).observe(document.documentElement, {
    attributeFilter: ['data-theme', 'style', 'class'],
  })
  editorLanguages.value = monaco.languages
    .getLanguages()
    .map(language => [language.id, language.aliases?.[0] ?? language.id] as const)
    .sort((a, b) => a[1].localeCompare(b[1]))
  return monaco
}

export function loadMonaco(): Promise<MonacoApi> {
  loading ??= load()
  loading.catch(() => (loading = null))
  return loading
}

/** what Settings change in every editor (font size, line wrapping, minimap) */
export const editorOptions = (settings: Settings): Monaco.editor.IEditorOptions => ({
  fontSize: settings.editorFontSize || 13,
  wordWrap: settings.editorWrap ? 'on' : 'off',
  minimap: { enabled: settings.editorMinimap !== false },
})

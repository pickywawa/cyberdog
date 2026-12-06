// The web workers of Monaco (language services run apart from the page), bundled by Vite.
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

const WORKERS: Array<[labels: string[], create: new () => Worker]> = [
  [['json'], JsonWorker],
  [['css', 'scss', 'less'], CssWorker],
  [['html', 'handlebars', 'razor'], HtmlWorker],
  [['typescript', 'javascript'], TsWorker],
]

export function workerFor(label: string): Worker {
  const Create = WORKERS.find(([labels]) => labels.includes(label))?.[1] ?? EditorWorker
  return new Create()
}

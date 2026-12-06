// The tab bar of the editor: the name of each open file, and which tabs fit in the bar.

interface Named {
  name: string
  path: string
}

/** its name; two open files with the same name show their folder too */
export function tabLabel(file: Named, files: readonly Named[]): string {
  if (!files.some(other => other !== file && other.name === file.name)) return file.name
  const folder = file.path.split('/').slice(-2, -1)[0] || '/'
  return `${file.name} — ${folder}`
}

/** the tabs kept when they do not all fit: the current one, then the others in order while there is room */
export function fittingTabs(widths: readonly number[], room: number, current: number): Set<number> {
  const keep = new Set([current])
  let used = widths[current] ?? 0
  for (const [index, width] of widths.entries()) {
    if (index === current) continue
    if (used + width > room) break
    keep.add(index)
    used += width
  }
  return keep
}

/** the label of the encoding in the status bar */
export const ENCODING_LABELS: Record<string, string> = {
  utf8: 'UTF-8',
  utf8bom: 'UTF-8 BOM',
  utf16le: 'UTF-16 LE',
  utf16be: 'UTF-16 BE',
  'windows-1252': 'Windows-1252',
}

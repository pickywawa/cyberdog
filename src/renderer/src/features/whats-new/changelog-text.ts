// The inline markdown of the release notes: **bold**, `code` and [links](https://…), as parts to render (no HTML).

export type TextPart =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; parts: TextPart[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; text: string; url: string }

const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g

function partOf(match: RegExpExecArray): TextPart {
  const [, bold, code, label, url] = match
  if (bold != null) return { kind: 'bold', parts: inlineParts(bold) }
  if (code != null) return { kind: 'code', text: code }
  return { kind: 'link', text: label ?? '', url: url ?? '' }
}

export function inlineParts(text: string): TextPart[] {
  const parts: TextPart[] = []
  const pattern = new RegExp(INLINE)
  let last = 0
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) })
    parts.push(partOf(match))
    last = pattern.lastIndex
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

/** 2026-12-06 → "December 6, 2026" in the language of the interface (the date as written when unreadable) */
export function releaseDate(iso: string, lang: string): string {
  const [year, month, day] = String(iso).split('-').map(Number)
  if (!year || !month || !day) return iso
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(year, month - 1, day))
  } catch {
    return iso
  }
}

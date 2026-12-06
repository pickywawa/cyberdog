// The portable, non-secret preferences of a server (website, tags, download folder), checked. No network or files.

export interface ServerOptions {
  website: string
  downloadDir: string
  tags: string[]
}

const CONTROL = /[\x00-\x1f]/ // eslint-disable-line no-control-regex

function invalid(): never {
  throw new Error('invalid_server_options')
}

function textOption(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || CONTROL.test(value)) invalid()
  return value.trim()
}

/** an http(s) page, without credentials */
function checkWebsite(website: string): void {
  if (!website) return
  let url: URL
  try {
    url = new URL(website)
  } catch {
    invalid()
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) invalid()
}

function tagsOf(tags: unknown): string[] {
  const bad = (tag: unknown) => typeof tag !== 'string' || !tag.trim() || tag.length > 64 || CONTROL.test(tag)
  if (!Array.isArray(tags) || tags.length > 30 || tags.some(bad)) invalid()
  return [...new Set((tags as string[]).map(tag => tag.trim()))]
}

/** the options sent, the saved ones (fallback) standing for those left out */
export function serverOptions(
  value: Record<string, unknown> = {},
  fallback: Partial<Record<keyof ServerOptions, unknown>> = {},
): ServerOptions {
  const pick = (key: keyof ServerOptions, empty: unknown) =>
    value[key] === undefined ? (fallback[key] ?? empty) : value[key]
  const website = textOption(pick('website', ''), 2048)
  const downloadDir = textOption(pick('downloadDir', ''), 4096)
  checkWebsite(website)
  return { website, downloadDir, tags: tagsOf(pick('tags', [])) }
}

// Text files for the built-in editor. The bytes on the server must survive an open / save untouched: the encoding
// is detected when the file is read and the same one is used to write it back (UTF-8 with or without BOM, UTF-16 LE /
// BE with BOM, Windows-1252 for anything that is not valid UTF-8: every byte maps to one character and back). A
// character the encoding cannot hold stops the save instead of being replaced. Binary files (NUL bytes) and files
// over 10 MB are left to an external application.

export const MAX_SIZE = 10 * 1024 * 1024
export const ENCODINGS = ['utf8', 'utf8bom', 'utf16le', 'utf16be', 'windows-1252'] as const

export type Encoding = (typeof ENCODINGS)[number]

export type DecodedFile =
  { binary: true } | { binary?: undefined; text: string; encoding: Encoding; eol: 'lf' | 'crlf'; mixedEol: boolean }

let cp1252: { chars: string; back: Map<string, number> } | undefined

function table(): { chars: string; back: Map<string, number> } {
  if (cp1252) return cp1252
  const chars = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i))
  const back = new Map<string, number>()
  for (let i = 0; i < chars.length; i++) back.set(chars[i] as string, i)
  return (cp1252 = { chars, back })
}

const count = (text: string, test: (index: number) => boolean, char: string): number => {
  let found = 0
  for (let i = text.indexOf(char); i >= 0; i = text.indexOf(char, i + 1)) if (test(i)) found++
  return found
}

/** the line ending used most; `mixed` when several kinds are present (the editor writes a single kind back) */
export function lineEndings(text: string): { eol: 'lf' | 'crlf'; mixed: boolean } {
  const crlf = count(text, i => text[i - 1] === '\r', '\n')
  const lf = count(text, i => text[i - 1] !== '\r', '\n')
  const cr = count(text, i => text[i + 1] !== '\n', '\r')
  const kinds = [crlf, lf, cr].filter(n => n > 0).length
  // a lone CR (old Mac files) also counts as mixed: the editor turns it into the main line ending
  return { eol: crlf > lf ? 'crlf' : 'lf', mixed: kinds > 1 || (cr > 0 && crlf + lf === 0) }
}

function strict(bytes: Uint8Array, label: string, from = 0): string | null {
  try {
    return new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes.subarray(from))
  } catch {
    return null
  }
}

/** a byte order mark, and the text after it when it decodes */
function withBom(b: Uint8Array): { text: string; encoding: Encoding } | null {
  const even = b.length % 2 === 0
  const candidates: Array<[boolean, Encoding, string, number]> = [
    [b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf, 'utf8bom', 'utf-8', 3],
    [b[0] === 0xff && b[1] === 0xfe && even, 'utf16le', 'utf-16le', 2],
    [b[0] === 0xfe && b[1] === 0xff && even, 'utf16be', 'utf-16be', 2],
  ]
  for (const [marked, encoding, label, from] of candidates) {
    const text = marked ? strict(b, label, from) : null
    if (text !== null) return { text, encoding }
  }
  return null
}

function windows1252(b: Uint8Array): string {
  const { chars } = table()
  let text = ''
  for (let i = 0; i < b.length; i += 65536) text += Array.from(b.subarray(i, i + 65536), byte => chars[byte]).join('')
  return text
}

/** the bytes of a file -> its text, encoding and line endings, or binary */
export function decode(bytes: Uint8Array | ArrayLike<number>): DecodedFile {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(Array.from(bytes))
  let decoded = withBom(b)
  if (!decoded) {
    if (b.subarray(0, 8192).includes(0)) return { binary: true }
    const utf8 = strict(b, 'utf-8')
    decoded = utf8 !== null ? { text: utf8, encoding: 'utf8' } : { text: windows1252(b), encoding: 'windows-1252' }
  }
  const { eol, mixed } = lineEndings(decoded.text)
  return { ...decoded, eol, mixedEol: mixed }
}

function encode1252(text: string, encoding: string): Buffer {
  const { back } = table()
  const out = Buffer.alloc(text.length)
  for (let i = 0; i < text.length; i++) {
    const byte = back.get(text[i] as string)
    if (byte === undefined)
      throw Object.assign(new Error('Character not available in ' + encoding + ': ' + text[i]), {
        code: 'unencodable',
        char: String.fromCodePoint(text.codePointAt(i) as number),
      })
    out[i] = byte
  }
  return out
}

function utf16be(text: string): Buffer {
  const bytes = Buffer.from(text, 'utf16le')
  bytes.swap16()
  return Buffer.concat([Buffer.from([0xfe, 0xff]), bytes])
}

const ENCODERS: Record<Encoding, (text: string) => Buffer> = {
  utf8: text => Buffer.from(text, 'utf8'),
  utf8bom: text => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]),
  utf16le: text => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]),
  utf16be,
  'windows-1252': text => encode1252(text, 'windows-1252'),
}

/** text -> bytes in `encoding`; throws { code: 'unencodable', char } when a character does not exist in it */
export function encode(text: string, encoding: string): Buffer {
  if (!(ENCODINGS as readonly string[]).includes(encoding)) throw new Error('Unknown encoding ' + encoding)
  return ENCODERS[encoding as Encoding](text)
}

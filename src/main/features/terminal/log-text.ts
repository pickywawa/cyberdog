// What a terminal displays, as plain text for its log file: the escape sequences (colours, cursor moves, titles) are
// removed and the line editing of the shell is replayed (backspace, carriage return, erase to the end of the line,
// cursor left / right), so a command corrected while typing is logged as it was run. Full-screen programs (vim, top,
// less) draw on the alternate screen: what they draw is left out. Only complete lines come out; a sequence cut by the
// end of a chunk waits for the next one.

const MAX_LINE = 10000
/** an unfinished escape sequence longer than this is dropped instead of waiting */
const MAX_CARRY = 512

/* eslint-disable no-control-regex -- escape sequences are made of control characters */
const CSI = /\x1b\[([0-?]*)[ -/]*([@-~])/y
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/y
const STRING = /\x1b[P^_X][^\x1b]*\x1b\\/y
const CHARSET = /\x1b[()*+-./][ -~]/y
const SHORT = /\x1b[ -/]*[0-~]/y
const ALTERNATE = /^\?(?:1049|1047|47)$/
/** the start of a sequence that the next chunk may finish */
const UNFINISHED = /^\x1b(?:\[[0-?]*[ -/]*|\][^\x07\x1b]*(?:\x1b)?|[P^_X][^\x1b]*(?:\x1b)?|[()*+\-./]|[ -/]*)$/
/* eslint-enable no-control-regex */
/** the sequences other than CSI, by the character after the escape */
const INTRODUCED: Array<[string, RegExp]> = [
  [']', OSC],
  ['P^_X', STRING],
  ['()*+-./', CHARSET],
]

/** the length of the sequence at `at`, or 0 */
function sequenceAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at
  return pattern.exec(text)
}

const count = (params: string): number => Math.max(1, Number.parseInt(params, 10) || 1)

export class LogText {
  private carry = ''
  private line: string[] = []
  private col = 0
  private alternate = false
  private out = ''

  /** the complete lines this chunk ends, each followed by \n */
  push(data: string): string {
    const text = this.carry + data
    this.carry = ''
    this.out = ''
    let i = 0
    while (i < text.length) {
      const char = text[i] as string
      if (char === '\x1b') {
        const used = this.escape(text, i)
        if (used > 0) {
          i += used
          continue
        }
        // unfinished: kept for the next chunk; malformed (or too long to wait for): the escape character is dropped
        const rest = text.slice(i)
        if (rest.length < MAX_CARRY && UNFINISHED.test(rest)) {
          this.carry = rest
          break
        }
        i++
        continue
      }
      this.character(char)
      i++
    }
    return this.out
  }

  /** what is left once the terminal closes */
  end(): string {
    this.out = ''
    this.carry = ''
    if (this.line.length) this.emit()
    return this.out
  }

  /** the length of the sequence at `at`, applying it; 0 when there is none (unfinished or malformed) */
  private escape(text: string, at: number): number {
    const kind = text[at + 1]
    if (!kind) return 0
    if (kind === '[') {
      const csi = sequenceAt(CSI, text, at)
      if (csi) this.control(csi[1] ?? '', csi[2] ?? '')
      return csi?.[0].length ?? 0
    }
    const pattern = INTRODUCED.find(([chars]) => chars.includes(kind))?.[1] ?? SHORT
    return sequenceAt(pattern, text, at)?.[0].length ?? 0
  }

  /** the CSI sequences of line editing, by their final character (n: their count, 1 by default) */
  private readonly edits: Record<string, (n: number, params: string) => void> = {
    K: (_n, params) => this.erase(params),
    C: n => (this.col = Math.min(MAX_LINE, this.col + n)),
    D: n => (this.col = Math.max(0, this.col - n)),
    G: n => (this.col = Math.min(MAX_LINE, n - 1)),
    P: n => void this.line.splice(this.col, n),
    '@': n => void this.line.splice(this.col, 0, ...Array.from({ length: n }, () => ' ')),
  }

  /** line editing changes the line; the other sequences (colours, screen) change nothing in the text */
  private control(params: string, final: string): void {
    if ((final === 'h' || final === 'l') && ALTERNATE.test(params)) {
      if (final === 'h' && this.line.length) this.emit()
      this.alternate = final === 'h'
      this.reset()
    } else if (!this.alternate) this.edits[final]?.(count(params), params)
  }

  /** erase in line: to its end (0), or all of it (2) */
  private erase(params: string): void {
    if (params === '' || params === '0') this.line.length = Math.min(this.line.length, this.col)
    else if (params === '2') this.line = Array.from({ length: this.col }, () => ' ')
  }

  private character(char: string): void {
    if (this.alternate) return
    if (char === '\n') return this.emit()
    if (char === '\r') return void (this.col = 0)
    if (char === '\b') return void (this.col = Math.max(0, this.col - 1))
    const code = char.charCodeAt(0)
    if ((code < 0x20 && char !== '\t') || code === 0x7f) return
    while (this.line.length < this.col) this.line.push(' ')
    this.line[this.col++] = char
    if (this.col >= MAX_LINE) this.emit()
  }

  private emit(): void {
    this.out += this.line.join('').trimEnd() + '\n'
    this.reset()
  }

  private reset(): void {
    this.line = []
    this.col = 0
  }
}

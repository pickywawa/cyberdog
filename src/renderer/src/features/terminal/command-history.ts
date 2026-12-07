// The commands run in the terminals, per server (or this computer), for the command palette. What is typed is
// followed until Enter; when the line was edited in ways that cannot be followed (arrows, Tab completion, the shell's
// history), the command is read on the screen after the prompt. A command is remembered only when the screen shows it:
// what the shell does not echo (a password asked by sudo) is never kept. Like bash's ignorespace, a command typed with
// a space first is not kept either. Kept on this computer only.

export const MAX_COMMANDS = 200
const MAX_LENGTH = 2000
const STORE_KEY = 'cyberdog.termHistory.v1'

/** the index of the last character of the escape sequence starting at `start` (ESC [ … final, or ESC and one) */
function escapeEnd(data: string, start: number): number {
  if (data[start + 1] !== '[' && data[start + 1] !== 'O') return start + 1
  let i = start + 2
  while (i < data.length && !/[@-~]/.test(data[i] as string)) i++
  return i
}

/** the line being typed in a terminal */
export class InputLine {
  text = ''
  /** every key since the start of the line was followed (no arrows, Tab, history…) */
  reliable = true

  /** what was typed; -> the line ended by Enter (null when Enter was not pressed) */
  feed(data: string): { text: string; reliable: boolean } | null {
    let ended: { text: string; reliable: boolean } | null = null
    for (let i = 0; i < data.length; i++) {
      const char = data[i] as string
      if (char === '\r') {
        ended = { text: this.text, reliable: this.reliable }
        this.reset()
      } else if (char === '\x7f' || char === '\b') this.text = this.text.slice(0, -1)
      else if (char === '\x03' || char === '\x15') this.reset()
      else if (char === '\x1b' || char < ' ') {
        // an arrow, Tab, Ctrl+R…: the line on the screen is the one to read
        this.reliable = false
        if (char === '\x1b') i = escapeEnd(data, i)
      } else this.text += char
    }
    return ended
  }

  reset(): void {
    this.text = ''
    this.reliable = true
  }
}

/** the command of a line of the screen: what follows the prompt ($, #, %, >, ❯ and a space); null without one */
export function afterPrompt(line: string): string | null {
  const found = /^.{0,200}?[$#%>❯]\s+(.*)$/.exec(line.trimEnd())
  return found ? (found[1] ?? '').trim() : null
}

/** the text before the cursor is a prompt waiting for a command ($, #, %, >, ❯ and a space) */
export const isPromptLine = (beforeCursor: string): boolean => /[$#%>❯] $/.test(beforeCursor)

/** the command to remember from the line typed and the line on the screen, or null */
export function commandOf(typed: { text: string; reliable: boolean }, screen: string): string | null {
  if (typed.reliable && /^\s/.test(typed.text)) return null
  const command = (typed.reliable ? typed.text : (afterPrompt(screen) ?? '')).trim()
  if (!command || command.length > MAX_LENGTH) return null
  // not echoed: a password, or a program reading its input without showing it
  return screen.includes(command) ? command : null
}

/** the list with the command first (once) */
export const remember = (list: readonly string[], command: string, max = MAX_COMMANDS): string[] =>
  [command, ...list.filter(other => other !== command)].slice(0, max)

/** the items whose text holds every word of the query (any order, any case) */
export function matching<T extends { text: string; label: string }>(items: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(item => {
    const haystack = `${item.label}\n${item.text}`.toLowerCase()
    return words.every(word => haystack.includes(word))
  })
}

type Store = Record<string, string[]>

function load(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {}
  } catch {
    return {}
  }
}

function save(store: Store): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    // full or unavailable: the history of this session stays in memory
  }
}

let store: Store | null = null
const current = (): Store => (store ??= load())

/** the commands of a server, the last first ('local' for this computer) */
export const historyOf = (key: string): string[] => [...(current()[key] ?? [])]

export function addToHistory(key: string, command: string): void {
  const all = current()
  all[key] = remember(all[key] ?? [], command)
  save(all)
}

export function clearHistory(key: string): void {
  const all = current()
  Reflect.deleteProperty(all, key)
  save(all)
}

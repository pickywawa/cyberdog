// Quoting for the POSIX shell of a server: the one function every command built from user input goes through.

/** A single-quoted shell word: any value, quotes included, reaches the command as one literal argument. */
export const shellQuote = (value: unknown): string => `'${String(value).replace(/'/g, `'\\''`)}'`

/** What a POSIX shell still runs inside double quotes, and a quote or a line break to leave them: Windows forbids `"`
 * and line breaks in names and `` ` `` or `$(` hardly ever appear, so a /C:/... folder holding one is taken for a Unix
 * server's folder and gets single quotes. */
const RUNS_IN_DOUBLE_QUOTES = /["`\r\n]|\$\(/

/**
 * `cd` for an interactive shell: OpenSSH for Windows reports SFTP paths as /C:/..., which cmd.exe and PowerShell
 * only accept without the leading slash and in double quotes (cmd.exe has no single quotes).
 */
export const cdCommand = (dir: string): string =>
  /^\/[A-Za-z]:(\/|$)/.test(dir) && !RUNS_IN_DOUBLE_QUOTES.test(dir)
    ? `cd "${dir.slice(1).padEnd(3, '/')}"`
    : `cd ${shellQuote(dir)}`

/**
 * The `cd` typed into an interactive shell, Enter included: a carriage return, as a keyboard sends it. A Unix
 * terminal turns it into a newline, while the console of a Windows server only runs a line on \r (with \n it stays
 * typed at the prompt).
 */
export const cdKeystrokes = (dir: string): string => `${cdCommand(dir)}\r`

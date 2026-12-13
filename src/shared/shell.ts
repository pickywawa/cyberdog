// Quoting for the POSIX shell of a server: the one function every command built from user input goes through.

/** A single-quoted shell word: any value, quotes included, reaches the command as one literal argument. */
export const shellQuote = (value: unknown): string => `'${String(value).replace(/'/g, `'\\''`)}'`

/**
 * `cd` for an interactive shell: OpenSSH for Windows reports SFTP paths as /C:/..., which cmd.exe and PowerShell
 * only accept without the leading slash and in double quotes (cmd.exe has no single quotes).
 */
export const cdCommand = (dir: string): string =>
  /^\/[A-Za-z]:(\/|$)/.test(dir) ? `cd "${dir.slice(1).padEnd(3, '/')}"` : `cd ${shellQuote(dir)}`

/**
 * The `cd` typed into an interactive shell, Enter included: a carriage return, as a keyboard sends it. A Unix
 * terminal turns it into a newline, while the console of a Windows server only runs a line on \r (with \n it stays
 * typed at the prompt).
 */
export const cdKeystrokes = (dir: string): string => `${cdCommand(dir)}\r`
